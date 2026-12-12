import { isAbsolute } from 'node:path';
import { createClient } from 'redis';
import { redisSplitConfiguration } from './redis-split-config.js';

export function redisStorageConfiguration(env) {
  const socketPath = env.REDIS_SOCKET_PATH?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.UPSPLASH_REDIS_REST_TOKEN;
  const split = redisSplitConfiguration(env);
  if (split === 'invalid') throw new Error('Invalid Redis configuration');
  if (socketPath && (!isAbsolute(socketPath) || socketPath.includes('\0'))) {
    throw new Error('Invalid Redis socket');
  }
  if (socketPath && split === 'disabled') {
    if (env.UPSTASH_REDIS_REST_URL || token) throw new Error('Conflicting Redis backends');
    return { socketPath };
  }
  const url = new URL(env.UPSTASH_REDIS_REST_URL);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !token) {
    throw new Error('Invalid Redis configuration');
  }
  return { url: url.href, token };
}

export async function redisStorageCommand(config, fetchImpl, args, timeoutMs, createRedisClient = createClient) {
  if (config.socketPath) {
    const client = createRedisClient({
      socket: { path: config.socketPath, connectTimeout: timeoutMs, reconnectStrategy: false },
      disableOfflineQueue: true,
    });
    client.on('error', () => console.error('[redis-storage] Lokaler Redis ist nicht verfügbar.'));
    let timeout;
    try {
      await client.connect();
      return await Promise.race([
        client.sendCommand(args),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Redis command timed out')), timeoutMs);
        }),
      ]);
    } catch (error) {
      console.error('[redis-storage] Lokaler Redis-Befehl fehlgeschlagen.');
      throw error;
    } finally {
      if (timeout) clearTimeout(timeout);
      if (client.isOpen) client.destroy();
    }
  }
  const response = await fetchImpl(config.url, {
    method: 'POST', headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args), signal: AbortSignal.timeout(timeoutMs), redirect: 'error',
  });
  if (!response.ok) throw new Error('Storage unavailable');
  const result = await response.json();
  if (!result || result.error || !Object.hasOwn(result, 'result')) throw new Error('Storage unavailable');
  return result.result;
}
