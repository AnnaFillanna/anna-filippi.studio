import { isAbsolute } from 'node:path';

export function redisSplitConfiguration(env) {
  const flag = env.REDIS_SPLIT_BACKENDS;
  if (!flag || flag === 'false') return 'disabled';
  if (flag !== 'true') return 'invalid';

  const socketPath = env.REDIS_SOCKET_PATH?.trim();
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.UPSPLASH_REDIS_REST_TOKEN;
  if (!socketPath || !isAbsolute(socketPath) || socketPath.includes('\0')
      || !env.UPSTASH_REDIS_REST_URL || !token?.trim()) return 'invalid';

  try {
    const url = new URL(env.UPSTASH_REDIS_REST_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return 'invalid';
  } catch {
    return 'invalid';
  }
  return 'enabled';
}
