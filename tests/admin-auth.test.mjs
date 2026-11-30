import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transformWithEsbuild } from 'vite';

async function loadModule(path, importedModules, globals = {}) {
  const source = await readFile(path, 'utf8');
  const { code } = await transformWithEsbuild(source, path, {
    loader: 'ts',
    format: 'cjs',
  });
  const module = { exports: {} };
  const context = {
    module,
    exports: module.exports,
    require: (specifier) => {
      if (Object.hasOwn(importedModules, specifier)) return importedModules[specifier];
      throw new Error(`Unexpected import: ${specifier}`);
    },
    console,
    Request,
    Response,
    Headers,
    URL,
    TextEncoder,
    TextDecoder,
    process,
    JSON,
    Number,
    Error,
    SyntaxError,
    setTimeout,
    ...globals,
  };
  vm.runInNewContext(code, context);
  return module.exports;
}

function adminHeaders() {
  return new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Robots-Tag': 'noindex, nofollow, noarchive',
    'X-Content-Type-Options': 'nosniff',
  });
}

function makeAuthContext(overrides = {}) {
  const calls = {
    signIn: [],
    signOut: [],
    clearCookies: 0,
    enroll: [],
    unenroll: [],
    challengeAndVerify: [],
    authorize: 0,
    rpc: [],
    rateLimit: [],
  };
  const auth = {
    signInWithPassword: async (credentials) => {
      calls.signIn.push(credentials);
      return { error: null };
    },
    signOut: async (options) => {
      calls.signOut.push(options);
      return { error: null };
    },
    refreshSession: async () => ({ error: null }),
    getUser: async () => ({ data: { user: { id: 'user-id' } }, error: null }),
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1' }, error: null }),
      listFactors: async () => ({ data: { all: [], totp: [] }, error: null }),
      enroll: async (params) => {
        calls.enroll.push(params);
        return {
          data: { id: 'c1000000-0000-4000-8000-000000000001', totp: { qr_code: '<svg/>', secret: 'private-test-secret' } },
          error: null,
        };
      },
      unenroll: async (params) => {
        calls.unenroll.push(params);
        return { error: null };
      },
      challengeAndVerify: async (params) => {
        calls.challengeAndVerify.push(params);
        return { error: null };
      },
    },
  };
  const context = {
    supabase: {
      auth,
      rpc: async (name) => {
        calls.rpc.push(name);
        return { data: overrides.enrollmentAllowed ?? true, error: overrides.enrollmentPermissionError ?? null };
      },
    },
    getResponseHeaders: adminHeaders,
    setCookie: () => {},
  };
  return { calls, auth, context, rateLimitResult: { allowed: true, retryAfter: 600 }, ...overrides };
}

async function loadSessionHandler(overrides = {}) {
  const state = makeAuthContext(overrides);
  const authorization = overrides.authorization ?? {
    kind: 'authorized',
    userId: 'user-id',
    project: { id: 'project-id', name: 'Anna Filippi Studio', slug: 'anna-filippi-studio' },
    role: 'owner',
  };
  const imports = {
    '../../server/admin-auth': {
      authorizeAdmin: async () => {
        state.calls.authorize += 1;
        return authorization;
      },
      clearAdminAuthCookies: () => { state.calls.clearCookies += 1; },
      createAdminRequestContext: () => state.context,
      createAdminSecurityHeaders: adminHeaders,
      isSameOriginMutation: (request) => request.headers.get('origin') === new URL(request.url).origin,
    },
    '../../server/admin-rate-limit': {
      checkAdminLoginRateLimit: async (email, address) => {
        state.calls.rateLimit.push({ email, address });
        return state.rateLimitResult;
      },
    },
  };
  const module = await loadModule('api/admin/session.ts', imports);
  return { handler: module.handleAdminSessionRequest, methods: module, state };
}

function request(path, method = 'GET', options = {}) {
  return new Request(`https://studio.example${path}`, {
    method,
    headers: options.headers,
    body: options.body,
  });
}

test('Session-API verweigert nicht authentifizierte und nicht autorisierte Zugriffe ohne Cache', async () => {
  const { methods } = await loadSessionHandler();
  assert.equal(typeof methods.GET, 'function');
  assert.equal(typeof methods.POST, 'function');
  assert.equal(typeof methods.DELETE, 'function');
  for (const authorization of [{ kind: 'unauthenticated' }, { kind: 'forbidden' }]) {
    const { handler, state } = await loadSessionHandler({ authorization });
    const response = await handler(request('/api/admin/session'));
    assert.equal(response.status, authorization.kind === 'forbidden' ? 403 : 401);
    assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
    assert.match(response.headers.get('x-robots-tag'), /noindex/);
    if (authorization.kind === 'unauthenticated') assert.equal(state.calls.clearCookies, 1);
  }
});

test('Session-API leitet AAL1-Sitzungen in den MFA-Flow und setzt no-store', async () => {
  const { handler } = await loadSessionHandler({
    authorization: {
      kind: 'mfa_required',
      factorId: 'c1000000-0000-4000-8000-000000000001',
    },
  });
  const response = await handler(request('/api/admin/session'));
  assert.equal(response.status, 428);
  assert.deepEqual(await response.json(), {
    status: 'mfa_required',
    factorId: 'c1000000-0000-4000-8000-000000000001',
  });
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
});

test('Schreibende Anfragen verlangen same-origin und JSON mit begrenzter Eingabe', async () => {
  const { handler } = await loadSessionHandler();
  const crossOrigin = await handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'anna@example.com', password: 'passphrase' }),
  }));
  assert.equal(crossOrigin.status, 403);

  const wrongContentType = await handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'text/plain' },
    body: 'credentials',
  }));
  assert.equal(wrongContentType.status, 415);

  const invalidCredentials = await handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'invalid', password: '' }),
  }));
  assert.equal(invalidCredentials.status, 400);

  const tooLarge = await handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'anna@example.com', password: 'x'.repeat(9000) }),
  }));
  assert.equal(tooLarge.status, 413);
});

test('Login ist invite-only, prüft die Projektmitgliedschaft und gibt keine User-Metadaten aus', async () => {
  const body = JSON.stringify({ email: 'anna@example.com', password: 'private-passphrase' });
  const unapproved = await loadSessionHandler({ authorization: { kind: 'forbidden' } });
  const denied = await unapproved.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body,
  }));
  assert.equal(denied.status, 403);
  assert.equal(unapproved.state.calls.signOut.length, 1);
  assert.equal(unapproved.state.calls.signOut[0].scope, 'local');

  const approved = await loadSessionHandler();
  const accepted = await approved.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body,
  }));
  assert.equal(accepted.status, 200);
  assert.equal(approved.state.calls.signIn.length, 1);
  assert.equal(approved.state.calls.signIn[0].email, 'anna@example.com');
  assert.equal(approved.state.calls.signIn[0].password, 'private-passphrase');
  assert.deepEqual(approved.state.calls.rateLimit, [{ email: 'anna@example.com', address: 'local' }]);
  assert.deepEqual(await accepted.json(), { status: 'authenticated' });

  const rateLimited = await loadSessionHandler();
  rateLimited.state.auth.signInWithPassword = async () => ({ error: { status: 429 } });
  const limitedResponse = await rateLimited.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body,
  }));
  assert.equal(limitedResponse.status, 429);
});

test('Login wird vor dem Auth-Dienst nach Überschreiten des Limits blockiert', async () => {
  const limited = await loadSessionHandler({
    rateLimitResult: { allowed: false, retryAfter: 600 },
  });
  const response = await limited.handler(request('/api/admin/session', 'POST', {
    headers: {
      Origin: 'https://studio.example',
      'Content-Type': 'application/json',
      'x-vercel-forwarded-for': '203.0.113.8',
    },
    body: JSON.stringify({ email: 'anna@example.com', password: 'attempt' }),
  }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '600');
  assert.equal(limited.state.calls.signIn.length, 0);
  assert.equal(limited.state.calls.rateLimit[0].address, '203.0.113.8');
});

test('Passwort-Login mit AAL1 fordert MFA an, ohne die Sitzung freizugeben', async () => {
  const pending = await loadSessionHandler({
    authorization: {
      kind: 'mfa_required',
      factorId: 'c1000000-0000-4000-8000-000000000001',
    },
  });
  const response = await pending.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'sign_in',
      email: 'anna@example.com',
      password: 'valid-test-password',
    }),
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: 'mfa_required',
    factorId: 'c1000000-0000-4000-8000-000000000001',
  });
  assert.equal(pending.state.calls.signOut.length, 0);
});

test('TOTP wird erst nach ausdrücklichem Start eingerichtet und verifiziert', async () => {
  const setup = await loadSessionHandler();
  const enrollmentResponse = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'begin_totp_enrollment' }),
  }));
  assert.equal(enrollmentResponse.status, 200);
  assert.deepEqual(await enrollmentResponse.json(), {
    status: 'mfa_enrollment',
    factorId: 'c1000000-0000-4000-8000-000000000001',
    qrCode: 'data:image/svg+xml;utf-8,<svg/>',
    secret: 'private-test-secret',
  });
  assert.equal(setup.state.calls.enroll.length, 1);
  assert.equal(setup.state.calls.enroll[0].factorType, 'totp');
  assert.equal(setup.state.calls.enroll[0].friendlyName, 'Anna Filippi Studio');
  assert.deepEqual(setup.state.calls.rpc, ['analytics_totp_enrollment_allowed']);

  setup.state.auth.mfa.listFactors = async () => ({
    data: {
      all: [{
        id: 'c1000000-0000-4000-8000-000000000001',
        factor_type: 'totp',
        status: 'unverified',
      }],
      totp: [],
    },
    error: null,
  });
  const verified = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify_totp',
      factorId: 'c1000000-0000-4000-8000-000000000001',
      code: '123456',
    }),
  }));
  assert.equal(verified.status, 200);
  assert.deepEqual(await verified.json(), { status: 'authenticated' });
  assert.equal(setup.state.calls.authorize, 1);
  assert.equal(setup.state.calls.challengeAndVerify.length, 1);
  assert.equal(setup.state.calls.challengeAndVerify[0].factorId, 'c1000000-0000-4000-8000-000000000001');
  assert.equal(setup.state.calls.challengeAndVerify[0].code, '123456');
});

test('TOTP-Wiederanmeldung nach Faktorentzug erfordert eine unabhängige Freigabe', async () => {
  const recovery = await loadSessionHandler({ enrollmentAllowed: false });
  const response = await recovery.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'begin_totp_enrollment' }),
  }));
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: 'Eine neue MFA-Einrichtung ist für dieses Konto nicht freigegeben.',
  });
  assert.equal(recovery.state.calls.enroll.length, 0);
  assert.deepEqual(recovery.state.calls.rpc, ['analytics_totp_enrollment_allowed']);

  const unavailable = await loadSessionHandler({ enrollmentPermissionError: { status: 503 } });
  const failed = await unavailable.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'begin_totp_enrollment' }),
  }));
  assert.equal(failed.status, 503);
  assert.equal(unavailable.state.calls.enroll.length, 0);
});

test('TOTP-QR-Data-URL des Auth-SDK wird nicht doppelt präfixiert', async () => {
  const setup = await loadSessionHandler();
  setup.state.auth.mfa.enroll = async () => ({
    data: {
      id: 'c1000000-0000-4000-8000-000000000001',
      totp: { qr_code: 'data:image/svg+xml;utf-8,%3Csvg/%3E', secret: 'private-test-secret' },
    },
    error: null,
  });
  const response = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'begin_totp_enrollment' }),
  }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).qrCode, 'data:image/svg+xml;utf-8,%3Csvg/%3E');
});

test('Offene TOTP-Einrichtung wird nicht still entfernt und erfordert einen expliziten Neustart', async () => {
  const setup = await loadSessionHandler();
  setup.state.auth.mfa.listFactors = async () => ({
    data: {
      all: [{
        id: 'c1000000-0000-4000-8000-000000000001',
        factor_type: 'totp',
        status: 'unverified',
      }],
      totp: [],
    },
    error: null,
  });
  const pending = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'begin_totp_enrollment' }),
  }));
  assert.equal(pending.status, 409);
  assert.equal(setup.state.calls.unenroll.length, 0);

  const restarted = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'restart_totp_enrollment' }),
  }));
  assert.equal(restarted.status, 200);
  assert.equal(setup.state.calls.unenroll.length, 1);
  assert.equal(setup.state.calls.unenroll[0].factorId, 'c1000000-0000-4000-8000-000000000001');

  const invalidFactor = await setup.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify_totp',
      factorId: 'd1000000-0000-4000-8000-000000000001',
      code: '123456',
    }),
  }));
  assert.equal(invalidFactor.status, 400);
});

test('Ein ungültiger TOTP-Code erreicht die Autorisierungsprüfung nicht', async () => {
  const attempt = await loadSessionHandler();
  attempt.state.auth.mfa.listFactors = async () => ({
    data: {
      all: [{
        id: 'c1000000-0000-4000-8000-000000000001',
        factor_type: 'totp',
        status: 'verified',
      }],
      totp: [{ id: 'c1000000-0000-4000-8000-000000000001' }],
    },
    error: null,
  });
  let challengeCalled = false;
  attempt.state.auth.mfa.challengeAndVerify = async () => {
    challengeCalled = true;
    return { error: { status: 400 } };
  };
  const response = await attempt.handler(request('/api/admin/session', 'POST', {
    headers: { Origin: 'https://studio.example', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: 'verify_totp',
      factorId: 'c1000000-0000-4000-8000-000000000001',
      code: '123456',
    }),
  }));
  assert.equal(response.status, 401);
  assert.equal(challengeCalled, true);
  assert.equal(attempt.state.calls.authorize, 0);
});

test('Logout beendet lokale Sitzungen und entfernt abgelaufene Auth-Cookies', async () => {
  const active = await loadSessionHandler();
  const response = await active.handler(request('/api/admin/session', 'DELETE', {
    headers: { Origin: 'https://studio.example' },
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.equal(active.state.calls.signOut[0].scope, 'local');

  const expired = await loadSessionHandler();
  expired.state.auth.getUser = async () => ({
    data: { user: null },
    error: { status: 401 },
  });
  const expiredResponse = await expired.handler(request('/api/admin/session', 'DELETE', {
    headers: {
      Origin: 'https://studio.example',
      Cookie: 'sb-project-auth-token=expired',
    },
  }));
  assert.equal(expiredResponse.status, 204);
  assert.equal(expired.state.calls.clearCookies, 1);
});

test('Vercel-Proxy schützt Dashboard-Routen und verbirgt die statische Admin-Shell', async () => {
  let authorization = { kind: 'authorized' };
  let contextCreated = 0;
  let expiredCookiesCleared = 0;
  const headers = adminHeaders();
  const imports = {
    '@vercel/functions': {
      next: ({ headers: responseHeaders }) => new Response('next', { headers: responseHeaders }),
    },
    './server/admin-auth': {
      authorizeAdmin: async () => authorization,
      clearAdminAuthCookies: () => { expiredCookiesCleared += 1; },
      createAdminRequestContext: () => {
        contextCreated += 1;
        return { supabase: {}, getResponseHeaders: () => new Headers(headers) };
      },
      createAdminSecurityHeaders: adminHeaders,
    },
  };
  const module = await loadModule('proxy.ts', imports);
  const proxy = module.default;

  const login = await proxy(request('/admin/login'));
  assert.equal(login.status, 200);
  assert.equal(login.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');
  assert.equal(contextCreated, 0);

  const directShell = await proxy(request('/admin.html'));
  assert.equal(directShell.status, 404);
  const unauthenticated = await proxy(request('/admin/analytics'));
  assert.equal(unauthenticated.status, 303);
  assert.match(unauthenticated.headers.get('location'), /\/admin\/login\?returnTo=%2Fadmin%2Fanalytics/);
  assert.equal(contextCreated, 0);

  const protectedRequest = () => request('/admin/analytics', 'GET', { headers: { Cookie: 'sb-project-auth-token=valid' } });
  authorization = { kind: 'unauthenticated' };
  assert.equal((await proxy(protectedRequest())).status, 303);
  assert.equal(expiredCookiesCleared, 1);
  authorization = { kind: 'forbidden' };
  assert.equal((await proxy(protectedRequest())).status, 403);
  authorization = { kind: 'mfa_setup_required' };
  const mfaRedirect = await proxy(protectedRequest());
  assert.equal(mfaRedirect.status, 303);
  assert.match(mfaRedirect.headers.get('location'), /mfa=required/);
  authorization = { kind: 'authorized' };
  const allowed = await proxy(protectedRequest());
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('cache-control'), 'private, no-store, max-age=0');
  assert.equal(contextCreated, 4);

  const invalidMethod = await proxy(request('/admin/analytics', 'POST'));
  assert.equal(invalidMethod.status, 405);
});

test('Admin-Einstieg bleibt vom öffentlichen Einstieg getrennt', async () => {
  const publicEntry = await readFile('src/main.tsx', 'utf8');
  const adminEntry = await readFile('src/admin/main.tsx', 'utf8');
  assert.doesNotMatch(publicEntry, /admin\/(AdminApp|main)/);
  assert.match(adminEntry, /AdminApp/);
});

test('Serverautorisierung behandelt ungültige Sessions sicher und ignoriert User-Metadaten', async () => {
  const module = await loadModule('server/admin-auth.ts', {
    '@supabase/ssr': {
      createServerClient: () => ({}),
      parseCookieHeader: () => [],
      serializeCookieHeader: () => '',
    },
  });
  const makeClient = ({
    user,
    authError,
    project,
    projectError,
    membership,
    membershipError,
    currentLevel = 'aal2',
    factors = { all: [], totp: [] },
    assuranceError,
    factorsError,
    sessionValid = true,
    sessionError,
    calls = { from: 0 },
  }) => ({
    rpc: async () => ({ data: sessionValid, error: sessionError ?? null }),
    auth: {
      getUser: async () => ({ data: { user }, error: authError ?? null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel },
          error: assuranceError ?? null,
        }),
        listFactors: async () => ({ data: factors, error: factorsError ?? null }),
      },
    },
    from: (table) => {
      calls.from += 1;
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => table === 'analytics_projects'
          ? { data: project ?? null, error: projectError ?? null }
          : { data: membership ?? null, error: membershipError ?? null },
        then: (resolve, reject) => Promise.resolve({
          data: table === 'analytics_project_members' && membership ? [membership] : [],
          error: membershipError ?? null,
        }).then(resolve, reject),
      };
      return query;
    },
  });

  assert.equal(
    (await module.authorizeAdmin(makeClient({ user: null, authError: { status: 401 } }))).kind,
    'unauthenticated',
  );
  const unavailable = await module.authorizeAdmin(makeClient({ user: null, authError: { status: undefined } }));
  assert.equal(unavailable.kind, 'unavailable');
  if (unavailable.kind === 'unavailable') assert.equal(unavailable.code, 'auth');

  const forgedUser = { id: 'viewer-id', user_metadata: { role: 'owner' } };
  const revokedCalls = { from: 0 };
  assert.equal((await module.authorizeAdmin(makeClient({
    user: forgedUser, sessionValid: false, calls: revokedCalls,
  }))).kind, 'unauthenticated');
  assert.equal(revokedCalls.from, 0);
  assert.equal((await module.authorizeAdmin(makeClient({
    user: forgedUser, sessionError: { status: 503 },
  }))).kind, 'unavailable');
  const forbidden = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    project: { id: 'project-id', name: 'Studio', slug: 'anna-filippi-studio' },
    membership: null,
  }));
  assert.equal(forbidden.kind, 'forbidden');

  const authorized = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    project: { id: 'project-id', name: 'Studio', slug: 'anna-filippi-studio' },
    membership: { project_id: 'project-id', role: 'viewer' },
  }));
  assert.equal(authorized.kind, 'authorized');
  if (authorized.kind === 'authorized') {
    assert.equal(authorized.userId, 'viewer-id');
    assert.equal(authorized.role, 'viewer');
    assert.equal(authorized.project.slug, 'anna-filippi-studio');
  }

  const membershipCalls = { from: 0 };
  const mfaRequired = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    currentLevel: 'aal1',
    factors: {
      all: [{
        id: 'c1000000-0000-4000-8000-000000000001',
        factor_type: 'totp',
        status: 'verified',
      }],
      totp: [{ id: 'c1000000-0000-4000-8000-000000000001' }],
    },
    calls: membershipCalls,
  }));
  assert.equal(mfaRequired.kind, 'mfa_required');
  if (mfaRequired.kind === 'mfa_required') {
    assert.equal(mfaRequired.factorId, 'c1000000-0000-4000-8000-000000000001');
  }
  assert.equal(membershipCalls.from, 0);

  const setupPending = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    currentLevel: 'aal1',
    factors: {
      all: [{
        id: 'c1000000-0000-4000-8000-000000000002',
        factor_type: 'totp',
        status: 'unverified',
      }],
      totp: [],
    },
  }));
  assert.equal(setupPending.kind, 'mfa_setup_pending');
  if (setupPending.kind === 'mfa_setup_pending') {
    assert.equal(setupPending.factorId, 'c1000000-0000-4000-8000-000000000002');
  }

  const setupRequired = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    currentLevel: 'aal1',
  }));
  assert.equal(setupRequired.kind, 'mfa_setup_required');

  const assuranceUnavailable = await module.authorizeAdmin(makeClient({
    user: forgedUser,
    currentLevel: 'aal1',
    factorsError: { status: 503 },
  }));
  assert.equal(assuranceUnavailable.kind, 'unavailable');
  if (assuranceUnavailable.kind === 'unavailable') {
    assert.equal(assuranceUnavailable.code, 'auth');
  }
});

test('Server setzt geschützte HttpOnly-Session-Cookies', async () => {
  let serverOptions;
  const module = await loadModule('server/admin-auth.ts', {
    '@supabase/ssr': {
      createServerClient: (_url, _key, options) => {
        serverOptions = options;
        return { auth: {} };
      },
      parseCookieHeader: (header) => header ? [{ name: 'sb-project-auth-token', value: 'session' }] : [],
      serializeCookieHeader: (name, value, options) => (
        `${name}=${value}; HttpOnly=${options.httpOnly}; Secure=${options.secure}; SameSite=${options.sameSite}; Path=${options.path}`
      ),
    },
  }, {
    process: {
      env: {
        VITE_SUPABASE_URL: 'https://project.supabase.co',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_public_test',
      },
    },
  });
  const context = module.createAdminRequestContext(request('/admin/analytics'));
  assert.equal(serverOptions.cookieOptions.httpOnly, true);
  assert.equal(serverOptions.cookieOptions.secure, true);
  assert.equal(serverOptions.cookieOptions.sameSite, 'lax');
  serverOptions.cookies.setAll(
    [{ name: 'sb-project-auth-token', value: 'session-value', options: {} }],
    { 'Cache-Control': 'private, no-store' },
  );
  assert.match(context.getResponseHeaders().get('set-cookie'), /HttpOnly=true; Secure=true/);
  assert.equal(context.getResponseHeaders().get('cache-control'), 'private, no-store');
});
