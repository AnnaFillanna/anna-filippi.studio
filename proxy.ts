import { next } from '@vercel/functions';
import {
  authorizeAdmin,
  clearAdminAuthCookies,
  createAdminRequestContext,
  createAdminSecurityHeaders,
  type AdminAuthorization,
} from './server/admin-auth';

const protectedPaths = new Set([
  '/admin/analytics',
  '/admin/analytics/integrations',
  '/admin/analytics/settings',
]);

function response(status: number, message: string, headers: Headers): Response {
  headers.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(message, { status, headers });
}

function redirectToLogin(request: Request, headers: Headers, mfaRequired = false): Response {
  const url = new URL('/admin/login', request.url);
  url.searchParams.set('returnTo', new URL(request.url).pathname);
  if (mfaRequired) url.searchParams.set('mfa', 'required');
  headers.set('Location', url.toString());
  return new Response(null, { status: 303, headers });
}

function authorizationResponse(
  request: Request,
  authorization: AdminAuthorization,
  headers: Headers,
): Response | null {
  if (authorization.kind === 'authorized') return null;
  if (authorization.kind === 'unauthenticated') return redirectToLogin(request, headers);
  if (
    authorization.kind === 'mfa_required'
    || authorization.kind === 'mfa_setup_pending'
    || authorization.kind === 'mfa_setup_required'
  ) {
    return redirectToLogin(request, headers, true);
  }
  if (authorization.kind === 'forbidden') {
    return response(403, 'Für dieses Projekt ist kein Zugriff freigeschaltet.', headers);
  }
  console.error(`[admin-guard] Zugriff nicht verfügbar: ${authorization.code}`);
  return response(503, 'Der Admin-Bereich ist vorübergehend nicht verfügbar.', headers);
}

export async function handleAdminProxy(
  request: Request,
  continueRequest: (options: { headers: Headers }) => Response,
): Promise<Response> {
  const url = new URL(request.url);
  const headers = createAdminSecurityHeaders();

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return response(405, 'Methode nicht erlaubt.', headers);
  }

  if (url.pathname === '/admin.html') {
    return response(404, 'Nicht gefunden.', headers);
  }
  if (url.pathname === '/admin') {
    headers.set('Location', new URL('/admin/login', request.url).toString());
    return new Response(null, { status: 308, headers });
  }
  if (url.pathname === '/admin/login') return continueRequest({ headers });
  if (!protectedPaths.has(url.pathname)) {
    return response(404, 'Nicht gefunden.', headers);
  }
  if (!request.headers.get('cookie')) return redirectToLogin(request, headers);

  try {
    const context = createAdminRequestContext(request);
    const authorization = await authorizeAdmin(context.supabase);
    if (authorization.kind === 'unauthenticated') clearAdminAuthCookies(request, context);
    const result = authorizationResponse(request, authorization, context.getResponseHeaders());
    return result ?? continueRequest({ headers: context.getResponseHeaders() });
  } catch (error) {
    const code = error instanceof Error && error.name === 'AdminConfigurationError'
      ? 'configuration'
      : 'unexpected';
    console.error(`[admin-guard] Anfrage fehlgeschlagen: ${code}`);
    return response(503, 'Der Admin-Bereich ist vorübergehend nicht verfügbar.', headers);
  }
}

export default function proxy(request: Request): Promise<Response> {
  return handleAdminProxy(request, next);
}
