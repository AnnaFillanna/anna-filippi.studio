import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID, createHmac } from 'node:crypto';
import { createServer, request as httpRequest } from 'node:http';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transformWithEsbuild } from 'vite';

const enabled = process.env.ANALYTICS_LOCAL_AUTH_E2E === '1';
const docker = process.env.ANALYTICS_LOCAL_DOCKER_BIN
  || '/Applications/Docker.app/Contents/Resources/bin/docker';
const dbContainer = process.env.ANALYTICS_LOCAL_DB_CONTAINER || 'supabase_db_project';
const tables = [
  'analytics_projects',
  'analytics_project_members',
  'analytics_integrations',
  'analytics_daily_metrics',
  'analytics_search_queries',
  'analytics_sync_logs',
];

function runSql(sql) {
  return execFileSync(docker, [
    'exec', '-i', dbContainer, 'psql', '-U', 'postgres', '-d', 'postgres',
    '-X', '-v', 'ON_ERROR_STOP=1', '-At',
  ], { input: sql, encoding: 'utf8' }).trim();
}

async function loadModule(path, importedModules, fetchImpl) {
  const source = await readFile(path, 'utf8');
  const { code } = await transformWithEsbuild(source, path, {
    loader: 'ts',
    format: 'cjs',
  });
  const module = { exports: {} };
  vm.runInNewContext(code, {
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
    AbortSignal,
    TextEncoder,
    TextDecoder,
    process,
    JSON,
    Number,
    Error,
    SyntaxError,
    setTimeout,
    fetch: fetchImpl,
  });
  return module.exports;
}

function makeTotp(secret, timestamp = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const character of secret.toUpperCase().replace(/=+$/, '')) {
    bits += alphabet.indexOf(character).toString(2).padStart(5, '0');
  }
  const key = Buffer.from(bits.match(/.{8}/g).map((part) => parseInt(part, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(timestamp / 30000)));
  const digest = createHmac('sha1', key).update(counter).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

function cookieHeader(cookies) {
  return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
}

function saveCookies(response, cookies) {
  const headers = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
  for (const header of headers) {
    const [pair, ...attributes] = header.split(';');
    const separator = pair.indexOf('=');
    if (separator < 1) continue;
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    if (attributes.some((attribute) => /^\s*max-age=0\s*$/i.test(attribute)) || !value) {
      cookies.delete(name);
    } else {
      cookies.set(name, value);
    }
  }
}

function sessionRequest(path, cookies, method = 'GET', body) {
  const headers = new Headers({
    Origin: 'http://127.0.0.1:3000',
    'x-vercel-forwarded-for': '203.0.113.24',
  });
  if (cookies?.size) headers.set('Cookie', cookieHeader(cookies));
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return new Request(`http://127.0.0.1:3000${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function adapterRequest(port, path, cookies) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      host: '127.0.0.1',
      port,
      path,
      headers: {
        host: 'annafilippi.studio',
        'x-real-ip': '203.0.113.24',
        'x-forwarded-proto': 'https',
        cookie: cookieHeader(cookies),
      },
    }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode));
    });
    request.on('error', reject);
    request.end();
  });
}

test('real AAL2-TOTP-Faktorentzug sperrt altes Token in Session API, Proxy und allen Analytics-Tabellen', {
  skip: !enabled,
}, async () => {
  const apiUrl = process.env.VITE_SUPABASE_URL;
  const publishableKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const anonKey = process.env.ANALYTICS_LOCAL_ANON_KEY;
  assert.ok(apiUrl && publishableKey && anonKey, 'Lokale Supabase-Testvariablen fehlen.');
  const parsedUrl = new URL(apiUrl);
  assert.ok(
    parsedUrl.hostname === '127.0.0.1' || parsedUrl.hostname === 'localhost',
    'Der Auth-E2E-Test darf nur gegen lokales Supabase laufen.',
  );

  const projectId = runSql(
    "select id from public.analytics_projects where slug = 'anna-filippi-studio'",
  );
  assert.match(projectId, /^[0-9a-f-]{36}$/i, 'Lokales Anna-Filippi-Studio-Projekt fehlt.');

  const email = `phase24-${randomUUID()}@example.invalid`;
  const password = randomBytes(32).toString('base64url');
  const integrationId = randomUUID();
  let userId;
  let testClient;
  let adapterServer;
  const cookies = new Map();
  const nativeFetch = globalThis.fetch;
  const counters = new Map();
  const testFetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    if (url.hostname === 'redis.example.invalid') {
      const command = JSON.parse(init.body);
      const accountCount = (counters.get(command[3]) ?? 0) + 1;
      const addressCount = (counters.get(command[4]) ?? 0) + 1;
      counters.set(command[3], accountCount);
      counters.set(command[4], addressCount);
      return Response.json({ result: [accountCount, addressCount] });
    }
    assert.ok(['127.0.0.1', 'localhost'].includes(url.hostname), 'Nur lokales Supabase darf erreicht werden.');
    return nativeFetch(input, init);
  };
  process.env.RATE_LIMIT_SECRET = 'local-phase24-test-secret-never-used-outside-tests';
  process.env.UPSTASH_REDIS_REST_TOKEN = 'local-test-token';
  process.env.UPSTASH_REDIS_REST_URL = 'https://redis.example.invalid';
  const clientIp = '203.0.113.24';
  const imports = await import('@supabase/ssr');

  try {
    globalThis.fetch = testFetch;
    const { createClient } = await import('@supabase/supabase-js');
    const signupClient = createClient(apiUrl, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const signup = await signupClient.auth.signUp({ email, password });
    assert.equal(signup.error, null, 'Lokaler Auth-Testbenutzer konnte nicht erstellt werden.');
    userId = signup.data.user?.id;
    assert.ok(userId, 'Lokaler Auth-Dienst hat keine Benutzer-ID zurückgegeben.');

    runSql(`
      insert into public.analytics_project_members (project_id, user_id, role)
      values ('${projectId}', '${userId}', 'owner');
      insert into public.analytics_totp_enrollment_permissions (user_id, authorized_by)
      values ('${userId}', '${userId}');
      insert into public.analytics_integrations (
        id, project_id, provider, external_property_id, status
      ) values (
        '${integrationId}', '${projectId}', 'google_search_console',
        'phase24-factor-removal-test', 'connected'
      );
      insert into public.analytics_daily_metrics (
        project_id, integration_id, source, metric_key, metric_date, value, unit
      ) values (
        '${projectId}', '${integrationId}', 'google_search_console', 'clicks',
        date '2026-11-30', 1, 'count'
      );
      insert into public.analytics_search_queries (
        project_id, integration_id, source, metric_date, query, clicks, impressions
      ) values (
        '${projectId}', '${integrationId}', 'google_search_console',
        date '2026-11-30', 'phase24-factor-removal-test', 1, 1
      );
      insert into public.analytics_sync_logs (
        project_id, integration_id, source, status, rows_received, rows_upserted
      ) values (
        '${projectId}', '${integrationId}', 'google_search_console', 'succeeded', 1, 1
      );
    `);

    const authModule = await loadModule('server/admin-auth.ts', {
      '@supabase/ssr': imports,
    }, testFetch);
    const rateLimitModule = await loadModule('server/admin-rate-limit.ts', {
      'node:crypto': { createHmac },
    }, testFetch);
    const sessionModule = await loadModule('api/admin/session.ts', {
      '../../server/admin-auth': authModule,
      '../../server/admin-rate-limit': rateLimitModule,
    }, testFetch);
    const api = sessionModule.handleAdminSessionRequest;

    const login = await api(sessionRequest('/api/admin/session', new Map(), 'POST', {
      action: 'sign_in',
      email,
      password,
    }));
    saveCookies(login, cookies);
    assert.equal(login.status, 200);
    assert.deepEqual(await login.json(), { status: 'mfa_setup_required' });

    const enrollment = await api(sessionRequest('/api/admin/session', cookies, 'POST', {
      action: 'begin_totp_enrollment',
    }));
    saveCookies(enrollment, cookies);
    assert.equal(enrollment.status, 200);
    const enrollmentBody = await enrollment.json();
    assert.equal(enrollmentBody.status, 'mfa_enrollment');

    const verification = await api(sessionRequest('/api/admin/session', cookies, 'POST', {
      action: 'verify_totp',
      factorId: enrollmentBody.factorId,
      code: makeTotp(enrollmentBody.secret),
    }));
    saveCookies(verification, cookies);
    assert.equal(verification.status, 200);
    assert.deepEqual(await verification.json(), { status: 'authenticated' });
    assert.equal(
      runSql(`select count(*) from public.analytics_totp_enrollment_history where user_id = '${userId}'`),
      '1',
    );
    assert.equal(
      runSql(`select count(*) from public.analytics_totp_enrollment_permissions where user_id = '${userId}'`),
      '0',
    );

    const sessionContext = imports.createServerClient(apiUrl, publishableKey, {
      cookies: {
        getAll: () => [...cookies].map(([name, value]) => ({ name, value })),
        setAll: (updates) => {
          for (const cookie of updates) cookies.set(cookie.name, cookie.value);
        },
      },
    });
    testClient = sessionContext;
    const currentSession = await testClient.auth.getSession();
    assert.ok(currentSession.data.session, 'AAL2-Sitzung wurde nicht aus den Session-Cookies gelesen.');
    const oldAccessToken = currentSession.data.session.access_token;
    const oldCookies = new Map(cookies);

    const restRequest = (table, currentToken) => {
      const column = table === 'analytics_project_members' ? 'user_id' : 'id';
      const value = table === 'analytics_project_members' ? userId : projectId;
      const filterColumn = table === 'analytics_projects' ? 'id' : 'project_id';
      const filter = table === 'analytics_project_members'
        ? `${column}=eq.${value}`
        : `${filterColumn}=eq.${value}`;
      const endpoint = `${process.env.VITE_SUPABASE_URL}/rest/v1/${table}?select=*&${filter}`;
      return nativeFetch(endpoint, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${currentToken}`,
        },
      });
    };

    for (const table of tables) {
      const response = await restRequest(table, oldAccessToken);
      assert.equal(response.status, 200, `AAL2-Lesezugriff auf ${table} muss vor dem Entzug funktionieren.`);
      assert.equal((await response.json()).length, 1, `Testdatensatz in ${table} fehlt.`);
    }

    const proxyModule = await loadModule('proxy.ts', {
      '@vercel/functions': { next: () => new Response('next') },
      './server/admin-auth': authModule,
    }, testFetch);
    const beforeRemoval = await proxyModule.default(
      sessionRequest('/admin/analytics', oldCookies),
    );
    assert.equal(beforeRemoval.status, 200, 'AAL2-Zugriff über den Proxy muss vor dem Entzug funktionieren.');

    const { createHetznerHandler } = await import('../dist-server/server.mjs');
    adapterServer = createServer(createHetznerHandler({
      PUBLIC_ORIGIN: 'https://annafilippi.studio',
      SOCKET_PATH: '/tmp/unused-studio-e2e.sock',
      ADMIN_HTML_PATH: 'dist/admin.html',
    }));
    await new Promise(resolve => adapterServer.listen(0, '127.0.0.1', resolve));
    const port = adapterServer.address().port;
    assert.equal(await adapterRequest(port, '/admin/analytics', oldCookies), 200);
    assert.equal(await adapterRequest(port, '/api/admin/session', oldCookies), 200);

    const removalClient = imports.createServerClient(apiUrl, publishableKey, {
      cookies: {
        getAll: () => [...oldCookies].map(([name, value]) => ({ name, value })),
        setAll: () => {},
      },
    });
    const factorRemoval = await removalClient.auth.mfa.unenroll({
      factorId: enrollmentBody.factorId,
    });
    assert.equal(factorRemoval.error, null, 'Echter TOTP-Faktorentzug beim lokalen Auth-Dienst ist fehlgeschlagen.');

    const oldTokenSession = await api(sessionRequest('/api/admin/session', oldCookies));
    assert.ok(
      [401, 428].includes(oldTokenSession.status),
      'Altes AAL2-Token muss die Session API nach Faktorentzug als unauthentifiziert oder MFA-pflichtig ablehnen.',
    );
    const oldTokenProxy = await proxyModule.default(
      sessionRequest('/admin/analytics', oldCookies),
    );
    assert.equal(
      oldTokenProxy.status,
      303,
      'Altes AAL2-Token muss der Proxy nach Faktorentzug zum Login umleiten.',
    );
    assert.equal(await adapterRequest(port, '/admin/analytics', oldCookies), 303);
    assert.ok([401, 428].includes(await adapterRequest(port, '/api/admin/session', oldCookies)));

    for (const table of tables) {
      const response = await restRequest(table, oldAccessToken);
      assert.equal(response.status, 200, `Direkter REST-Zugriff auf ${table} muss sicher leer bleiben.`);
      assert.deepEqual(await response.json(), [], `Altes AAL2-Token kann nach Faktorentzug ${table} lesen.`);
    }

    const passwordLogin = await api(sessionRequest('/api/admin/session', new Map(), 'POST', {
      action: 'sign_in',
      email,
      password,
    }));
    const passwordCookies = new Map();
    saveCookies(passwordLogin, passwordCookies);
    assert.equal(passwordLogin.status, 200);
    assert.deepEqual(await passwordLogin.json(), { status: 'mfa_setup_required' });
    const unauthorizedRecovery = await api(sessionRequest(
      '/api/admin/session',
      passwordCookies,
      'POST',
      { action: 'begin_totp_enrollment' },
    ));
    assert.equal(
      unauthorizedRecovery.status,
      403,
      'Passwort-Login darf nach Faktorentzug keine eigenmächtige Neueinschreibung starten.',
    );
  } finally {
    if (adapterServer) await new Promise(resolve => adapterServer.close(resolve));
    globalThis.fetch = nativeFetch;
    if (userId) {
      runSql(`
        delete from public.analytics_integrations where id = '${integrationId}';
        delete from public.analytics_project_members where user_id = '${userId}';
        delete from auth.users where id = '${userId}';
      `);
    }
  }
});
