import { createHmac } from 'node:crypto';
import { isAbsolute } from 'node:path';
import { createClient } from 'redis';

const windowSeconds = 600;
const accountLimit = 5;
const addressLimit = 30;
const incrementScript = `
local account_count = redis.call('INCR', KEYS[1])
if account_count == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local address_count = redis.call('INCR', KEYS[2])
if address_count == 1 then redis.call('EXPIRE', KEYS[2], ARGV[1]) end
return {account_count, address_count}
`;

type RateLimitEnv = {
  REDIS_SOCKET_PATH?: string;
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;
  UPSPLASH_REDIS_REST_TOKEN?: string;
  RATE_LIMIT_SECRET?: string;
};

type RateLimitConfig =
  | { kind: 'local'; socketPath: string; secret: string }
  | { kind: 'upstash'; url: string; token: string; secret: string };

function configuration(env: RateLimitEnv): RateLimitConfig {
  const socketPath = env.REDIS_SOCKET_PATH?.trim();
  const rawUrl = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.UPSPLASH_REDIS_REST_TOKEN;
  const secret = env.RATE_LIMIT_SECRET;

  if (socketPath) {
    if (!isAbsolute(socketPath) || socketPath.includes('\0')) {
      throw new Error('Lokale Admin-Anmeldebegrenzung ist nicht sicher konfiguriert.');
    }
    if (rawUrl || token) {
      throw new Error('Mehrere Backends für die Admin-Anmeldebegrenzung sind konfiguriert.');
    }
    if (!secret || secret.length < 32) {
      throw new Error('Admin-Anmeldebegrenzung ist nicht konfiguriert.');
    }
    return { kind: 'local', socketPath, secret };
  }

  if (!rawUrl || !token || !secret || secret.length < 32) {
    throw new Error('Admin-Anmeldebegrenzung ist nicht konfiguriert.');
  }

  const url = new URL(rawUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('Admin-Anmeldebegrenzung ist nicht sicher konfiguriert.');
  }
  return { kind: 'upstash', url: url.href, token, secret };
}

async function evaluateLocalRedis(
  socketPath: string,
  keys: string[],
  createRedisClient: typeof createClient,
): Promise<unknown> {
  const client = createRedisClient({
    socket: {
      path: socketPath,
      connectTimeout: 2000,
      reconnectStrategy: false,
    },
    disableOfflineQueue: true,
  });
  client.on('error', () => {
    console.error('[admin-rate-limit] Lokaler Redis ist nicht verfügbar.');
  });

  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await client.connect();
    const result = await Promise.race([
      client.eval(incrementScript, { keys, arguments: [String(windowSeconds)] }),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error('Redis-Befehl überschritt das Zeitlimit.')), 2000);
      }),
    ]);
    return result;
  } finally {
    if (timeout) clearTimeout(timeout);
    client.destroy();
  }
}

export async function checkAdminLoginRateLimit(
  email: string,
  address: string,
  env: RateLimitEnv = process.env,
  fetchImpl: typeof fetch = globalThis.fetch,
  createRedisClient: typeof createClient = createClient,
): Promise<{ allowed: boolean; retryAfter: number }> {
  if (!address || address.length > 200) {
    throw new Error('Vertrauenswürdige Client-Adresse für die Anmeldebegrenzung fehlt.');
  }
  const config = configuration(env);
  const digest = (dimension: string, value: string) => createHmac('sha256', config.secret)
    .update(`admin-login:v1:${dimension}:${value}`)
    .digest('hex');
  const keys = [
    `admin-login:v1:account:${digest('account', email.trim().toLowerCase())}`,
    `admin-login:v1:address:${digest('address', address)}`,
  ];

  if (config.kind === 'local') {
    const result = await evaluateLocalRedis(config.socketPath, keys, createRedisClient);
    if (
      !Array.isArray(result)
      || result.length !== 2
      || !result.every((count) => Number.isSafeInteger(count) && count > 0)
    ) {
      throw new Error('Ungültige Antwort der lokalen Admin-Anmeldebegrenzung.');
    }

    const [accountCount, addressCount] = result as [number, number];
    return {
      allowed: accountCount <= accountLimit && addressCount <= addressLimit,
      retryAfter: windowSeconds,
    };
  }

  const response = await fetchImpl(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(['EVAL', incrementScript, '2', ...keys, String(windowSeconds)]),
    signal: AbortSignal.timeout(2000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Admin-Anmeldebegrenzung ist nicht verfügbar.');
  const result = await response.json() as { result?: unknown; error?: unknown };
  if (
    !result
    || result.error
    || !Array.isArray(result.result)
    || result.result.length !== 2
    || !result.result.every((count) => Number.isSafeInteger(count) && count > 0)
  ) {
    throw new Error('Ungültige Antwort der Admin-Anmeldebegrenzung.');
  }

  const [accountCount, addressCount] = result.result as [number, number];
  return {
    allowed: accountCount <= accountLimit && addressCount <= addressLimit,
    retryAfter: windowSeconds,
  };
}
