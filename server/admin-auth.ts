import {
  createServerClient,
  parseCookieHeader,
  serializeCookieHeader,
  type CookieOptions,
} from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnalyticsRole, Database } from '../src/lib/supabase/database.types';

export const ADMIN_PROJECT_SLUG = 'anna-filippi-studio';

export type AdminRequestContext = {
  supabase: SupabaseClient<Database>;
  getResponseHeaders: () => Headers;
  setCookie: (name: string, value: string, options?: CookieOptions) => void;
};

export type AdminAuthorization =
  | {
      kind: 'authorized';
      userId: string;
      project: { id: string; name: string; slug: string };
      role: AnalyticsRole;
    }
  | { kind: 'mfa_required'; factorId: string }
  | { kind: 'mfa_setup_pending'; factorId: string }
  | { kind: 'mfa_setup_required' }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' }
  | { kind: 'unavailable'; code: 'configuration' | 'auth' | 'project' | 'membership' };

export class AdminConfigurationError extends Error {
  constructor() {
    super('Admin-Supabase-Konfiguration ist unvollständig oder ungültig.');
    this.name = 'AdminConfigurationError';
  }
}

export function createAdminSecurityHeaders(): Headers {
  return new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
}

export function isSameOriginMutation(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;

  try {
    return origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export function createAdminRequestContext(request: Request): AdminRequestContext {
  const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!supabaseUrl || !publishableKey || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new AdminConfigurationError();
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(supabaseUrl);
  } catch {
    throw new AdminConfigurationError();
  }
  const localHost = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';
  if (
    (parsedUrl.protocol !== 'https:' && !(localHost && parsedUrl.protocol === 'http:'))
    || parsedUrl.username
    || parsedUrl.password
    || parsedUrl.search
    || parsedUrl.hash
    || parsedUrl.pathname !== '/'
  ) {
    throw new AdminConfigurationError();
  }

  const secure = new URL(request.url).protocol === 'https:';
  const responseHeaders = createAdminSecurityHeaders();
  const pendingCookies = new Map<string, string>();
  const cookieDefaults: CookieOptions = {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  };
  const setCookie = (name: string, value: string, options: CookieOptions = {}) => {
    pendingCookies.set(
      name,
      serializeCookieHeader(name, value, { ...cookieDefaults, ...options, httpOnly: true, secure }),
    );
  };

  const supabase = createServerClient<Database>(supabaseUrl, publishableKey, {
    cookieOptions: cookieDefaults,
    cookies: {
      getAll: () => parseCookieHeader(request.headers.get('cookie') ?? ''),
      setAll: (cookiesToSet, headers) => {
        for (const cookie of cookiesToSet) setCookie(cookie.name, cookie.value, cookie.options);
        for (const [name, value] of Object.entries(headers)) responseHeaders.set(name, value);
      },
    },
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: false,
      persistSession: true,
    },
  });

  return {
    supabase,
    setCookie,
    getResponseHeaders: () => {
      const headers = new Headers(responseHeaders);
      for (const cookie of pendingCookies.values()) headers.append('Set-Cookie', cookie);
      return headers;
    },
  };
}

export async function authorizeAdmin(
  supabase: SupabaseClient<Database>,
): Promise<AdminAuthorization> {
  const { data: userData, error: authError } = await supabase.auth.getUser();
  if (authError) {
    return authError.status === 400 || authError.status === 401 || authError.status === 403
      ? { kind: 'unauthenticated' }
      : { kind: 'unavailable', code: 'auth' };
  }
  if (!userData.user) return { kind: 'unauthenticated' };

  const { data: assurance, error: assuranceError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assuranceError) return { kind: 'unavailable', code: 'auth' };

  if (assurance.currentLevel !== 'aal2') {
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError) return { kind: 'unavailable', code: 'auth' };
    const verifiedFactor = factors.totp[0];
    if (verifiedFactor) return { kind: 'mfa_required', factorId: verifiedFactor.id };
    const pendingFactor = factors.all.find(
      (factor) => factor.factor_type === 'totp' && factor.status === 'unverified',
    );
    return pendingFactor
      ? { kind: 'mfa_setup_pending', factorId: pendingFactor.id }
      : { kind: 'mfa_setup_required' };
  }

  const { data: sessionValid, error: sessionError } =
    await supabase.rpc('analytics_session_is_valid');
  if (sessionError) return { kind: 'unavailable', code: 'auth' };
  if (sessionValid !== true) return { kind: 'unauthenticated' };

  const { data: memberships, error: membershipError } = await supabase
    .from('analytics_project_members')
    .select('project_id, role')
    .eq('user_id', userData.user.id);
  if (membershipError) return { kind: 'unavailable', code: 'membership' };
  if (!memberships?.length) return { kind: 'forbidden' };

  const { data: project, error: projectError } = await supabase
    .from('analytics_projects')
    .select('id, name, slug')
    .eq('slug', ADMIN_PROJECT_SLUG)
    .eq('is_active', true)
    .maybeSingle();
  if (projectError) return { kind: 'unavailable', code: 'project' };
  if (!project) return { kind: 'forbidden' };

  const membership = memberships.find((candidate) => candidate.project_id === project.id);
  if (!membership) return { kind: 'forbidden' };

  return {
    kind: 'authorized',
    userId: userData.user.id,
    project,
    role: membership.role,
  };
}

export function clearAdminAuthCookies(request: Request, context: AdminRequestContext): void {
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  if (!supabaseUrl) return;

  const projectReference = new URL(supabaseUrl).hostname.split('.')[0];
  const cookiePrefix = `sb-${projectReference}-auth-token`;
  for (const cookie of parseCookieHeader(request.headers.get('cookie') ?? '')) {
    if (cookie.name === cookiePrefix || cookie.name.startsWith(`${cookiePrefix}.`)) {
      context.setCookie(cookie.name, '', {
        expires: new Date(0),
        maxAge: 0,
      });
    }
  }
}
