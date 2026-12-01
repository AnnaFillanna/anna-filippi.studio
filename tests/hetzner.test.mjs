import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { createHetznerHandler } from '../dist-server/server.mjs';
import { createRatingsHandler } from '../api/project-ratings.js';
import { createLegalHandler } from '../api/legal.js';
import { createHmac } from 'node:crypto';

const config = {
  PUBLIC_ORIGIN: 'https://annafilippi.studio',
  SOCKET_PATH: '/tmp/test-studio.sock',
  ADMIN_HTML_PATH: 'dist/admin.html',
};
const headers = {
  host: 'annafilippi.studio',
  'x-real-ip': '192.0.2.10',
  'x-forwarded-proto': 'https',
};
let realServer, mockServer, realPort, mockPort;
let captured;

function call(port, path, options = {}) {
  return new Promise((resolve, reject) => {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method: options.method ?? 'GET',
      headers: { ...headers, ...options.headers },
    }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks).toString(),
      }));
    });
    req.on('error', reject);
    if (options.body !== undefined) req.write(options.body);
    req.end();
  });
}

async function listen(handler) {
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

before(async () => {
  const mockHandler = async (req, res) => {
    captured = req;
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true });
  };
  const mocked = {
    contact: mockHandler,
    ratings: mockHandler,
    legal: mockHandler,
    handleAdminSessionRequest: async req => {
      captured = req;
      const result = new Response('{}', { headers: { 'Content-Type': 'application/json' } });
      result.headers.append('Set-Cookie', 'first=a; HttpOnly; Secure; Path=/');
      result.headers.append('Set-Cookie', 'second=b; HttpOnly; Secure; Path=/');
      return result;
    },
    adminGuard: async (_req, next) => {
      const responseHeaders = new Headers({ 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex' });
      responseHeaders.append('Set-Cookie', 'first=a; HttpOnly; Secure; Path=/');
      responseHeaders.append('Set-Cookie', 'second=b; HttpOnly; Secure; Path=/');
      return next({ headers: responseHeaders });
    },
  };
  realServer = await listen(createHetznerHandler(config));
  mockServer = await listen(createHetznerHandler(config, mocked));
  realPort = realServer.address().port;
  mockPort = mockServer.address().port;
});

after(async () => {
  await Promise.all([realServer, mockServer].filter(Boolean).map(server => new Promise(resolve => server.close(resolve))));
});

test('proxy boundary rejects untrusted host, scheme, missing or invalid address', async () => {
  for (const bad of [
    { host: 'attacker.example' },
    { 'x-forwarded-proto': 'http' },
    { 'x-real-ip': 'not-an-ip' },
    { 'x-real-ip': '' },
  ]) assert.equal((await call(realPort, '/health', { headers: bad })).status, 400);
  assert.equal((await call(realPort, '/health')).status, 200);
  assert.throws(() => createHetznerHandler({ ...config, PUBLIC_ORIGIN: 'http://annafilippi.studio' }));
});

test('staging origin with a port is preserved for HTTPS origin and redirects', async () => {
  const server = await listen(createHetznerHandler({ ...config, PUBLIC_ORIGIN: 'https://staging.annafilippi.studio:8443' }));
  try {
    const port = server.address().port;
    const result = await call(port, '/admin/analytics', { headers: { host: 'staging.annafilippi.studio:8443' } });
    assert.equal(result.status, 303);
    assert.match(result.headers.location, /^https:\/\/staging\.annafilippi\.studio:8443\/admin\/login\?/);
    assert.equal((await call(port, '/admin/analytics', { headers: { host: 'staging.annafilippi.studio' } })).status, 400);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('actual admin guard denies direct shell, anonymous dashboard and unknown admin paths', async () => {
  assert.equal((await call(realPort, '/admin.html')).status, 404);
  const dashboard = await call(realPort, '/admin/analytics');
  assert.equal(dashboard.status, 303);
  assert.match(dashboard.headers.location, /^https:\/\/annafilippi\.studio\/admin\/login\?/);
  assert.match(dashboard.headers['cache-control'], /no-store/);
  assert.equal((await call(realPort, '/admin/unknown')).status, 404);
  assert.equal((await call(realPort, '/admin/analytics', { method: 'POST' })).status, 405);
  const login = await call(realPort, '/admin/login');
  assert.equal(login.status, 200);
  assert.match(login.body, /admin-root/);
  assert.match(login.headers['x-robots-tag'], /noindex/);
});

test('node adapter replaces attacker-controlled forwarding headers for all APIs', async () => {
  for (const path of ['/api/contact', '/api/project-ratings', '/api/legal']) {
    const result = await call(mockPort, path, {
      method: 'POST',
      headers: { 'x-vercel-forwarded-for': '203.0.113.1', 'x-forwarded-for': '203.0.113.2' },
      body: 'test',
    });
    assert.equal(result.status, 200);
    assert.equal(captured.headers['x-vercel-forwarded-for'], '192.0.2.10');
    assert.equal(captured.headers['x-forwarded-for'], undefined);
    assert.equal(captured.socket.remoteAddress, '192.0.2.10');
    assert.equal(Buffer.isBuffer(captured.body), path === '/api/legal');
  }
});

test('admin adapter preserves secure origin, client identity and separate Set-Cookie headers', async () => {
  const session = await call(mockPort, '/api/admin/session', {
    method: 'POST',
    headers: {
      origin: 'https://annafilippi.studio',
      'content-type': 'application/json',
      'x-vercel-forwarded-for': '203.0.113.1',
    },
    body: '{}',
  });
  assert.equal(captured.url, 'https://annafilippi.studio/api/admin/session');
  assert.equal(captured.headers.get('x-vercel-forwarded-for'), '192.0.2.10');
  assert.equal(session.headers['set-cookie'].length, 2);
  assert.ok(session.headers['set-cookie'].every(value => value.includes('Secure') && value.includes('HttpOnly')));
  const admin = await call(mockPort, '/admin/analytics', { headers: { cookie: 'test=1' } });
  assert.equal(admin.status, 200);
  assert.equal(admin.headers['set-cookie'].length, 2);
  assert.match(admin.headers['cache-control'], /no-store/);
});

test('adapter enforces each body limit and rejects compression and unknown routes', async () => {
  for (const [path, limit] of [
    ['/api/contact', 16000],
    ['/api/project-ratings', 512],
    ['/api/admin/session', 8192],
    ['/api/legal', 2 * 1024 * 1024],
  ]) {
    const result = await call(mockPort, path, { method: 'POST', body: 'x'.repeat(limit + 1) });
    assert.equal(result.status, 413, path);
  }
  assert.equal((await call(mockPort, '/api/contact', { method: 'POST', headers: { 'content-encoding': 'gzip' }, body: 'a' })).status, 415);
  assert.equal((await call(mockPort, '/api/unknown')).status, 404);
});

test('real API handlers work through the adapter using exclusively mocked providers', async () => {
  const settings = {
    CONTACT_ENABLED: 'true',
    CONTACT_ALLOWED_ORIGINS: 'https://annafilippi.studio',
    CONTACT_EMAIL_FROM: 'test@example.org',
    CONTACT_EMAIL_TO: 'owner@example.org',
    RESEND_API_KEY: 'test-only',
    UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid/',
    UPSTASH_REDIS_REST_TOKEN: 'test-only',
    RATE_LIMIT_SECRET: 'test-only-secret-01234567890123456789',
    PROJECT_RATINGS_ENABLED: 'true',
    IT_RECHT_API_TOKEN: 'test-only-legal',
    VERCEL: '',
  };
  const previous = Object.fromEntries(Object.keys(settings).map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  const calls = [];
  const records = new Map();
  const provider = async (url, options) => {
    calls.push({ url, options });
    if (url === 'https://api.resend.com/emails') return { ok: true, json: async () => ({ id: 'test-mail' }) };
    assert.equal(url, settings.UPSTASH_REDIS_REST_URL);
    const args = JSON.parse(options.body);
    let result;
    if (args[0] === 'SET') { records.set(args[1], args[2]); result = 'OK'; }
    else if (args[0] === 'GET') result = records.get(args[1]) ?? null;
    else if (args[3]?.startsWith('ratings:v1:project:')) result = [1, 4, 4, 1];
    else result = 1;
    return { ok: true, json: async () => ({ result }) };
  };
  Object.assign(process.env, settings);
  globalThis.fetch = provider;
  let server;
  try {
    server = await listen(createHetznerHandler(config, {
      ratings: createRatingsHandler({ env: settings, fetchImpl: provider }),
      legal: createLegalHandler({ env: settings, fetchImpl: provider }),
    }));
    const port = server.address().port;
    const contact = await call(port, '/api/contact', {
      method: 'POST',
      headers: {
        origin: 'https://annafilippi.studio',
        'content-type': 'application/json',
        'idempotency-key': '12345678-1234-1234-1234-123456789abc',
        'x-vercel-forwarded-for': '203.0.113.1',
      },
      body: JSON.stringify({ name: 'Test', email: 'test@example.org', project: 'Webdesign / Website', budget: '', message: 'Nur eine Testanfrage.', website: '' }),
    });
    assert.equal(contact.status, 200);
    const contactRate = calls.map(entry => {
      try { return JSON.parse(entry.options.body); } catch { return []; }
    }).find(args => args[3]?.startsWith('contact:rate:'));
    const digest = createHmac('sha256', settings.RATE_LIMIT_SECRET).update('192.0.2.10').digest('hex');
    assert.equal(contactRate[3], `contact:rate:${digest}`);
    const rating = await call(port, '/api/project-ratings', {
      method: 'POST', headers: { origin: 'https://annafilippi.studio', 'content-type': 'application/json' },
      body: '{"project":"dana","stars":4}',
    });
    assert.equal(rating.status, 200);
    assert.equal(JSON.parse(rating.body).myVote, 4);
    const legal = await call(port, '/api/legal', {
      method: 'POST', headers: { 'content-type': 'text/xml' },
      body: '<api><api_version>1.0</api_version><user_auth_token>test-only-legal</user_auth_token><action>getversion</action></api>',
    });
    assert.equal(legal.status, 200);
    assert.match(legal.body, /<status>success<\/status>/);
    assert.ok(calls.every(entry => [settings.UPSTASH_REDIS_REST_URL, 'https://api.resend.com/emails'].includes(entry.url)));
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
