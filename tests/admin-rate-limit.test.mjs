import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { transformWithEsbuild } from 'vite';

async function loadRateLimiter(fetchImpl) {
  const source = await readFile('server/admin-rate-limit.ts', 'utf8');
  const { code } = await transformWithEsbuild(source, 'server/admin-rate-limit.ts', {
    loader: 'ts',
    format: 'cjs',
  });
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module,
    exports: module.exports,
    require: (specifier) => {
      if (specifier === 'node:crypto') return { createHmac };
      throw new Error(`Unexpected import: ${specifier}`);
    },
    process,
    URL,
    AbortSignal,
    fetch: fetchImpl,
    Error,
    Number,
    JSON,
    Object,
  });
  return {
    checkAdminLoginRateLimit: module.exports.checkAdminLoginRateLimit,
    fetchImpl,
  };
}

const env = {
  UPSTASH_REDIS_REST_URL: 'https://redis.example.invalid',
  UPSTASH_REDIS_REST_TOKEN: 'test-token',
  RATE_LIMIT_SECRET: 'test-secret-with-more-than-thirty-two-characters',
};

test('Login-Limiter nutzt atomare Account- und Adresszähler mit gehashten Schlüsseln', async () => {
  let requestBody;
  const { checkAdminLoginRateLimit } = await loadRateLimiter(async (_url, options) => {
    requestBody = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({ result: [5, 12] }),
    };
  });

  const result = await checkAdminLoginRateLimit(
    ' Anna@Example.com ',
    '203.0.113.8',
    env,
  );
  assert.equal(result.allowed, true);
  assert.equal(result.retryAfter, 600);
  assert.equal(requestBody[0], 'EVAL');
  assert.equal(requestBody[1].includes('INCR'), true);
  assert.equal(requestBody[2], '2');
  assert.equal(requestBody[3], `admin-login:v1:account:${createHmac('sha256', env.RATE_LIMIT_SECRET).update('admin-login:v1:account:anna@example.com').digest('hex')}`);
  assert.equal(requestBody[4], `admin-login:v1:address:${createHmac('sha256', env.RATE_LIMIT_SECRET).update('admin-login:v1:address:203.0.113.8').digest('hex')}`);
  assert.equal(JSON.stringify(requestBody).includes('Anna@Example.com'), false);
  assert.equal(JSON.stringify(requestBody).includes('203.0.113.8'), false);
});

test('Login-Limiter sperrt nach fünf Konto- oder dreißig Adressversuchen', async () => {
  const { checkAdminLoginRateLimit } = await loadRateLimiter(async () => ({
    ok: true,
    json: async () => ({ result: [6, 31] }),
  }));
  const result = await checkAdminLoginRateLimit('anna@example.com', '203.0.113.8', env);
  assert.equal(result.allowed, false);
  assert.equal(result.retryAfter, 600);
});

test('Login-Limiter zählt wiederholte Versuche atomar über den gemeinsamen Speicher', async () => {
  const counters = new Map();
  const { checkAdminLoginRateLimit } = await loadRateLimiter(async (_url, options) => {
    const command = JSON.parse(options.body);
    const accountCount = (counters.get(command[3]) ?? 0) + 1;
    const addressCount = (counters.get(command[4]) ?? 0) + 1;
    counters.set(command[3], accountCount);
    counters.set(command[4], addressCount);
    return { ok: true, json: async () => ({ result: [accountCount, addressCount] }) };
  });
  const attempts = [];
  for (let attempt = 0; attempt < 6; attempt += 1) {
    attempts.push(await checkAdminLoginRateLimit('anna@example.com', '203.0.113.8', env));
  }
  assert.equal(attempts.slice(0, 5).every((attempt) => attempt.allowed), true);
  assert.equal(attempts[5].allowed, false);
});

test('Login-Limiter schlägt geschlossen bei fehlendem Redis oder ungültiger Konfiguration fehl', async () => {
  const { checkAdminLoginRateLimit } = await loadRateLimiter(async () => ({
    ok: false,
    json: async () => ({}),
  }));
  await assert.rejects(
    checkAdminLoginRateLimit('anna@example.com', '203.0.113.8', env),
    /nicht verfügbar/,
  );
  await assert.rejects(
    checkAdminLoginRateLimit('anna@example.com', '203.0.113.8', {
      ...env,
      UPSTASH_REDIS_REST_URL: 'http://redis.example.invalid',
    }),
    /nicht sicher konfiguriert/,
  );
});
