import {
  authorizeAdmin,
  clearAdminAuthCookies,
  createAdminRequestContext,
  createAdminSecurityHeaders,
  isSameOriginMutation,
  type AdminAuthorization,
  type AdminRequestContext,
} from '../../server/admin-auth';
import { checkAdminLoginRateLimit } from '../../server/admin-rate-limit';

type LoginCredentials = { email: string; password: string };
type SessionAction =
  | { kind: 'sign_in'; credentials: LoginCredentials }
  | { kind: 'begin_totp_enrollment' }
  | { kind: 'restart_totp_enrollment' }
  | { kind: 'verify_totp'; factorId: string; code: string };

function jsonResponse(
  status: number,
  payload: Record<string, string>,
  context?: AdminRequestContext,
  extraHeaders?: Record<string, string>,
): Response {
  const headers = context?.getResponseHeaders() ?? createAdminSecurityHeaders();
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [name, value] of Object.entries(extraHeaders ?? {})) headers.set(name, value);
  return new Response(JSON.stringify(payload), { status, headers });
}

function noContentResponse(context: AdminRequestContext): Response {
  return new Response(null, { status: 204, headers: context.getResponseHeaders() });
}

function parseCredentials(value: unknown): LoginCredentials | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const credentials = value as Record<string, unknown>;
  if (
    typeof credentials.email !== 'string'
    || credentials.email.length > 254
    || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(credentials.email)
    || typeof credentials.password !== 'string'
    || credentials.password.length < 1
    || credentials.password.length > 1024
  ) {
    return null;
  }
  return { email: credentials.email, password: credentials.password };
}

function parseAction(value: unknown): SessionAction | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;

  if (body.action === 'begin_totp_enrollment') return { kind: 'begin_totp_enrollment' };
  if (body.action === 'restart_totp_enrollment') return { kind: 'restart_totp_enrollment' };
  if (body.action === 'verify_totp') {
    if (
      typeof body.factorId !== 'string'
      || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.factorId)
      || typeof body.code !== 'string'
      || !/^\d{6}$/.test(body.code)
    ) {
      return null;
    }
    return { kind: 'verify_totp', factorId: body.factorId, code: body.code };
  }

  if (body.action === undefined || body.action === 'sign_in') {
    const credentials = parseCredentials(body);
    return credentials ? { kind: 'sign_in', credentials } : null;
  }
  return null;
}

async function readBody(request: Request, limit: number): Promise<string | 'too-large'> {
  const declaredLength = request.headers.get('content-length');
  if (declaredLength && Number(declaredLength) > limit) return 'too-large';
  if (!request.body) return '';

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > limit) {
      await reader.cancel();
      return 'too-large';
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function readAction(request: Request): Promise<SessionAction | null | 'too-large'> {
  const body = await readBody(request, 8192);
  if (body === 'too-large') return body;

  try {
    return parseAction(JSON.parse(body) as unknown);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
}

function authorizationResponse(
  authorization: AdminAuthorization,
  context: AdminRequestContext,
): Response {
  if (authorization.kind === 'mfa_required') {
    return jsonResponse(428, {
      status: 'mfa_required',
      factorId: authorization.factorId,
    }, context);
  }
  if (authorization.kind === 'mfa_setup_pending') {
    return jsonResponse(428, {
      status: 'mfa_setup_pending',
      factorId: authorization.factorId,
    }, context);
  }
  if (authorization.kind === 'mfa_setup_required') {
    return jsonResponse(428, { status: 'mfa_setup_required' }, context);
  }
  if (authorization.kind === 'unauthenticated') {
    return jsonResponse(401, { error: 'Anmeldung erforderlich.' }, context);
  }
  if (authorization.kind === 'forbidden') {
    return jsonResponse(403, { error: 'Für dieses Projekt ist kein Zugriff freigeschaltet.' }, context);
  }
  return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
}

async function finishSignIn(context: AdminRequestContext): Promise<Response> {
  const authorization = await authorizeAdmin(context.supabase);
  if (
    authorization.kind === 'mfa_required'
    || authorization.kind === 'mfa_setup_pending'
    || authorization.kind === 'mfa_setup_required'
  ) {
    if (authorization.kind === 'mfa_required') {
      return jsonResponse(200, {
        status: 'mfa_required',
        factorId: authorization.factorId,
      }, context);
    }
    if (authorization.kind === 'mfa_setup_pending') {
      return jsonResponse(200, {
        status: 'mfa_setup_pending',
        factorId: authorization.factorId,
      }, context);
    }
    return jsonResponse(200, { status: 'mfa_setup_required' }, context);
  }
  if (authorization.kind === 'authorized') {
    return jsonResponse(200, { status: 'authenticated' }, context);
  }

  const { error: signOutError } = await context.supabase.auth.signOut({ scope: 'local' });
  if (signOutError) {
    console.error('[admin-auth] Nicht autorisierte Sitzung konnte nicht beendet werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  return authorizationResponse(authorization, context);
}

async function enrollTotp(
  context: AdminRequestContext,
  restart: boolean,
): Promise<Response> {
  const { data: userData, error: userError } = await context.supabase.auth.getUser();
  if (userError) {
    return userError.status === 400 || userError.status === 401 || userError.status === 403
      ? jsonResponse(401, { error: 'Anmeldung erforderlich.' }, context)
      : jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  if (!userData.user) return jsonResponse(401, { error: 'Anmeldung erforderlich.' }, context);

  const { data: assurance, error: assuranceError } =
    await context.supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) {
    console.error('[admin-auth] MFA-Status konnte nicht geprüft werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  if (assurance.currentLevel === 'aal2') {
    return jsonResponse(409, { error: 'MFA ist für diese Sitzung bereits bestätigt.' }, context);
  }

  const { data: factors, error: factorsError } = await context.supabase.auth.mfa.listFactors();
  if (factorsError) {
    console.error('[admin-auth] MFA-Faktoren konnten nicht geladen werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  if (factors.totp.length > 0) {
    return jsonResponse(409, { error: 'Ein bestätigter TOTP-Faktor ist bereits vorhanden.' }, context);
  }

  const { data: enrollmentAllowed, error: enrollmentPermissionError } =
    await context.supabase.rpc('analytics_totp_enrollment_allowed');
  if (enrollmentPermissionError) {
    console.error('[admin-auth] Berechtigung für die MFA-Einrichtung konnte nicht geprüft werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  if (enrollmentAllowed !== true) {
    return jsonResponse(403, {
      error: 'Eine neue MFA-Einrichtung ist für dieses Konto nicht freigegeben.',
    }, context);
  }

  const pendingFactors = factors.all.filter(
    (factor) => factor.factor_type === 'totp' && factor.status === 'unverified',
  );
  if (pendingFactors.length > 0 && !restart) {
    return jsonResponse(409, {
      status: 'mfa_setup_pending',
      factorId: pendingFactors[0].id,
    }, context);
  }

  for (const factor of pendingFactors) {
    const { error: unenrollError } = await context.supabase.auth.mfa.unenroll({
      factorId: factor.id,
    });
    if (unenrollError) {
      console.error('[admin-auth] Nicht bestätigter MFA-Faktor konnte nicht ersetzt werden.');
      return jsonResponse(503, { error: 'Die MFA-Einrichtung konnte nicht neu gestartet werden.' }, context);
    }
  }

  const { data: enrollment, error: enrollmentError } = await context.supabase.auth.mfa.enroll({
    factorType: 'totp',
    friendlyName: 'Anna Filippi Studio',
  });
  if (enrollmentError) {
    if (enrollmentError.status === 429) {
      return jsonResponse(429, { error: 'Zu viele MFA-Versuche. Bitte später erneut versuchen.' }, context);
    }
    console.error('[admin-auth] TOTP-Faktor konnte nicht eingerichtet werden.');
    return jsonResponse(503, { error: 'Die MFA-Einrichtung ist vorübergehend nicht verfügbar.' }, context);
  }

  return jsonResponse(200, {
    status: 'mfa_enrollment',
    factorId: enrollment.id,
    qrCode: enrollment.totp.qr_code.startsWith('data:')
      ? enrollment.totp.qr_code
      : `data:image/svg+xml;utf-8,${enrollment.totp.qr_code}`,
    secret: enrollment.totp.secret,
  }, context);
}

async function verifyTotp(
  context: AdminRequestContext,
  factorId: string,
  code: string,
): Promise<Response> {
  const { data: userData, error: userError } = await context.supabase.auth.getUser();
  if (userError) {
    return userError.status === 400 || userError.status === 401 || userError.status === 403
      ? jsonResponse(401, { error: 'Anmeldung erforderlich.' }, context)
      : jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  if (!userData.user) return jsonResponse(401, { error: 'Anmeldung erforderlich.' }, context);

  const { data: factors, error: factorsError } = await context.supabase.auth.mfa.listFactors();
  if (factorsError) {
    console.error('[admin-auth] MFA-Faktoren konnten nicht geladen werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  const factor = factors.all.find(
    (item) => item.id === factorId && item.factor_type === 'totp',
  );
  if (!factor) return jsonResponse(400, { error: 'Der MFA-Code ist ungültig oder abgelaufen.' }, context);

  const { error: verifyError } = await context.supabase.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  if (verifyError) {
    if (verifyError.status === 429) {
      return jsonResponse(429, { error: 'Zu viele MFA-Versuche. Bitte später erneut versuchen.' }, context);
    }
    if (verifyError.status === undefined || verifyError.status >= 500) {
      console.error('[admin-auth] TOTP-Verifikation beim Auth-Dienst fehlgeschlagen.');
      return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
    }
    return jsonResponse(401, { error: 'Der MFA-Code ist ungültig oder abgelaufen.' }, context);
  }

  // Das erneuerte Token muss zeitlich nach der MFA-Bestätigung ausgestellt sein.
  await new Promise<void>((resolve) => setTimeout(resolve, 1100));
  const { error: refreshError } = await context.supabase.auth.refreshSession();
  if (refreshError) {
    console.error('[admin-auth] MFA-Sitzung konnte nicht erneuert werden.');
    return jsonResponse(503, { error: 'Die MFA-Sitzung konnte nicht erneuert werden.' }, context);
  }

  const authorization = await authorizeAdmin(context.supabase);
  if (authorization.kind === 'authorized') {
    return jsonResponse(200, { status: 'authenticated' }, context);
  }
  const { error: signOutError } = await context.supabase.auth.signOut({ scope: 'local' });
  if (signOutError) {
    console.error('[admin-auth] Nicht autorisierte MFA-Sitzung konnte nicht beendet werden.');
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
  return authorizationResponse(authorization, context);
}

export async function handleAdminSessionRequest(
  request: Request,
  createContext = createAdminRequestContext,
): Promise<Response> {
  if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
    return jsonResponse(405, { error: 'Methode nicht erlaubt.' });
  }
  if (request.method !== 'GET' && !isSameOriginMutation(request)) {
    return jsonResponse(403, { error: 'Ungültige Anfrage.' });
  }
  if (
    request.method === 'POST'
    && !request.headers.get('content-type')?.toLowerCase().startsWith('application/json')
  ) {
    return jsonResponse(415, { error: 'JSON wird erwartet.' });
  }

  let context: AdminRequestContext | undefined;
  try {
    context = createContext(request);

    if (request.method === 'GET') {
      const authorization = await authorizeAdmin(context.supabase);
      if (authorization.kind !== 'authorized') {
        if (authorization.kind === 'unauthenticated') clearAdminAuthCookies(request, context);
        return authorizationResponse(authorization, context);
      }
      return jsonResponse(200, {
        projectName: authorization.project.name,
        projectSlug: authorization.project.slug,
        role: authorization.role,
      }, context);
    }

    if (request.method === 'POST') {
      const action = await readAction(request);
      if (action === 'too-large') {
        return jsonResponse(413, { error: 'Die Anfrage ist zu groß.' }, context);
      }
      if (!action) {
        return jsonResponse(400, { error: 'Die Anfrage ist ungültig.' }, context);
      }
      if (action.kind === 'begin_totp_enrollment' || action.kind === 'restart_totp_enrollment') {
        return enrollTotp(context, action.kind === 'restart_totp_enrollment');
      }
      if (action.kind === 'verify_totp') {
        return verifyTotp(context, action.factorId, action.code);
      }

      const forwardedAddress = request.headers.get('x-vercel-forwarded-for')
        ?.split(',')[0]
        .trim();
      const clientAddress = forwardedAddress || (process.env.VERCEL ? '' : 'local');
      let rateLimit: Awaited<ReturnType<typeof checkAdminLoginRateLimit>>;
      try {
        rateLimit = await checkAdminLoginRateLimit(action.credentials.email, clientAddress);
      } catch {
        console.error('[admin-auth] Login-Rate-Limit konnte nicht sicher geprüft werden.');
        return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
      }
      if (!rateLimit.allowed) {
        return jsonResponse(429, {
          error: 'Zu viele Anmeldeversuche. Bitte später erneut versuchen.',
        }, context, { 'Retry-After': String(rateLimit.retryAfter) });
      }

      const { error } = await context.supabase.auth.signInWithPassword(action.credentials);
      if (error) {
        if (error.status === 429) {
          return jsonResponse(429, { error: 'Zu viele Anmeldeversuche. Bitte später erneut versuchen.' }, context);
        }
        if (error.status === undefined || error.status >= 500) {
          console.error('[admin-auth] Anmeldung beim Auth-Dienst fehlgeschlagen.');
          return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
        }
        return jsonResponse(401, { error: 'E-Mail-Adresse oder Passwort ist ungültig.' }, context);
      }

      return finishSignIn(context);
    }

    const { data, error } = await context.supabase.auth.getUser();
    if (error && (error.status === undefined || error.status >= 500)) {
      console.error('[admin-auth] Logout konnte nicht sicher geprüft werden.');
      return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
    }
    if (data.user) {
      const { error: signOutError } = await context.supabase.auth.signOut({ scope: 'local' });
      if (signOutError) {
        console.error('[admin-auth] Logout beim Auth-Dienst fehlgeschlagen.');
        return jsonResponse(503, { error: 'Der Logout konnte nicht abgeschlossen werden.' }, context);
      }
    } else {
      clearAdminAuthCookies(request, context);
    }
    return noContentResponse(context);
  } catch (error) {
    const code = error instanceof Error && error.name === 'AdminConfigurationError'
      ? 'configuration'
      : 'unexpected';
    console.error(`[admin-auth] Anfrage fehlgeschlagen: ${code}`);
    return jsonResponse(503, { error: 'Der Admin-Dienst ist vorübergehend nicht verfügbar.' }, context);
  }
}

export function GET(request: Request): Promise<Response> {
  return handleAdminSessionRequest(request);
}

export function POST(request: Request): Promise<Response> {
  return handleAdminSessionRequest(request);
}

export function DELETE(request: Request): Promise<Response> {
  return handleAdminSessionRequest(request);
}
