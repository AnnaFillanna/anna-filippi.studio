export type AdminRole = 'owner' | 'admin' | 'viewer';

export type AdminSession = {
  projectName: string;
  projectSlug: string;
  role: AdminRole;
};

export type SessionResult =
  | { kind: 'authenticated'; session: AdminSession }
  | { kind: 'mfa_required'; factorId: string }
  | { kind: 'mfa_setup_pending'; factorId: string }
  | { kind: 'mfa_setup_required' }
  | { kind: 'unauthenticated' }
  | { kind: 'forbidden' };

export type LoginResult =
  | { kind: 'authenticated' }
  | { kind: 'mfa_required'; factorId: string }
  | { kind: 'mfa_setup_pending'; factorId: string }
  | { kind: 'mfa_setup_required' };

export type TotpEnrollment = {
  factorId: string;
  qrCode: string;
  secret: string;
};

function isAdminSession(value: unknown): value is AdminSession {
  if (typeof value !== 'object' || value === null) return false;
  const session = value as Record<string, unknown>;
  return typeof session.projectName === 'string'
    && typeof session.projectSlug === 'string'
    && (session.role === 'owner' || session.role === 'admin' || session.role === 'viewer');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFactorId(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export class AdminApiError extends Error {
  constructor(readonly status: number) {
    super('Admin-Anfrage konnte nicht abgeschlossen werden.');
    this.name = 'AdminApiError';
  }
}

export async function fetchAdminSession(): Promise<SessionResult> {
  const response = await fetch('/api/admin/session', {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 401) return { kind: 'unauthenticated' };
  if (response.status === 403) return { kind: 'forbidden' };
  if (response.status === 428) {
    const payload: unknown = await response.json();
    if (!isRecord(payload)) throw new AdminApiError(502);
    if (payload.status === 'mfa_required' && isFactorId(payload.factorId)) {
      return { kind: 'mfa_required', factorId: payload.factorId };
    }
    if (payload.status === 'mfa_setup_pending' && isFactorId(payload.factorId)) {
      return { kind: 'mfa_setup_pending', factorId: payload.factorId };
    }
    if (payload.status === 'mfa_setup_required') return { kind: 'mfa_setup_required' };
    throw new AdminApiError(502);
  }
  if (!response.ok) throw new AdminApiError(response.status);

  const payload: unknown = await response.json();
  if (!isAdminSession(payload)) throw new AdminApiError(502);
  return { kind: 'authenticated', session: payload };
}

export async function signIn(email: string, password: string): Promise<LoginResult> {
  const response = await fetch('/api/admin/session', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'sign_in', email, password }),
  });
  if (!response.ok) throw new AdminApiError(response.status);
  const payload: unknown = await response.json();
  if (!isRecord(payload)) throw new AdminApiError(502);
  if (payload.status === 'authenticated') return { kind: 'authenticated' };
  if (payload.status === 'mfa_required' && isFactorId(payload.factorId)) {
    return { kind: 'mfa_required', factorId: payload.factorId };
  }
  if (payload.status === 'mfa_setup_pending' && isFactorId(payload.factorId)) {
    return { kind: 'mfa_setup_pending', factorId: payload.factorId };
  }
  if (payload.status === 'mfa_setup_required') return { kind: 'mfa_setup_required' };
  throw new AdminApiError(502);
}

export async function beginTotpEnrollment(restart = false): Promise<TotpEnrollment> {
  const response = await fetch('/api/admin/session', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: restart ? 'restart_totp_enrollment' : 'begin_totp_enrollment',
    }),
  });
  if (!response.ok) throw new AdminApiError(response.status);
  const payload: unknown = await response.json();
  if (
    !isRecord(payload)
    || payload.status !== 'mfa_enrollment'
    || !isFactorId(payload.factorId)
    || typeof payload.qrCode !== 'string'
    || typeof payload.secret !== 'string'
  ) {
    throw new AdminApiError(502);
  }
  return {
    factorId: payload.factorId,
    qrCode: payload.qrCode,
    secret: payload.secret,
  };
}

export async function verifyTotp(factorId: string, code: string): Promise<void> {
  const response = await fetch('/api/admin/session', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'verify_totp', factorId, code }),
  });
  if (!response.ok) throw new AdminApiError(response.status);
  const payload: unknown = await response.json();
  if (!isRecord(payload) || payload.status !== 'authenticated') {
    throw new AdminApiError(502);
  }
}

export async function signOut(): Promise<void> {
  const response = await fetch('/api/admin/session', {
    method: 'DELETE',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) throw new AdminApiError(response.status);
}
