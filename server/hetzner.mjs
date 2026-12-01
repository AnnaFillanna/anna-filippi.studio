import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { readFile, lstat, unlink, chmod } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import contact from '../api/contact.js';
import ratings from '../api/project-ratings.js';
import legal from '../api/legal.js';
import { handleAdminSessionRequest } from '../api/admin/session.ts';
import { handleAdminProxy } from '../proxy.ts';

const limits = new Map([
  ['/api/contact', 16000],
  ['/api/project-ratings', 512],
  ['/api/legal', 2 * 1024 * 1024],
  ['/api/admin/session', 8192],
]);

function configuration(env) {
  const origin = new URL(env.PUBLIC_ORIGIN);
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/'
      || origin.search || origin.hash) {
    throw new Error('PUBLIC_ORIGIN must be an HTTPS origin without credentials or a path.');
  }
  if (!env.ADMIN_HTML_PATH || !env.SOCKET_PATH?.startsWith('/')) {
    throw new Error('ADMIN_HTML_PATH and an absolute SOCKET_PATH are required.');
  }
  return { origin: origin.origin, host: origin.host, adminHtml: env.ADMIN_HTML_PATH, socket: env.SOCKET_PATH };
}

function response(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(message);
}

async function body(req, limit) {
  const declared = req.headers['content-length'];
  if (declared && (!/^\d+$/.test(declared) || Number(declared) > limit)) {
    req.resume();
    return null;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      return null;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function createRequest(req, config, ip, bytes) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || name === 'host' || name.startsWith('x-forwarded-')
        || name === 'x-real-ip' || name === 'x-vercel-forwarded-for') continue;
    for (const item of Array.isArray(value) ? value : [value]) headers.append(name, item);
  }
  headers.set('x-vercel-forwarded-for', ip);
  const options = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') options.body = bytes;
  return new Request(new URL(req.url, config.origin), options);
}

function sendWebResponse(res, result, method) {
  for (const [name, value] of result.headers) {
    if (name !== 'set-cookie') res.setHeader(name, value);
  }
  const cookies = result.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.statusCode = result.status;
  return method === 'HEAD' || !result.body
    ? res.end()
    : result.arrayBuffer().then(data => res.end(Buffer.from(data)));
}

function nodeResponse(res) {
  const adapter = {
    setHeader: (name, value) => res.setHeader(name, value),
    status: code => { res.statusCode = code; return adapter; },
    json: value => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(value));
      return adapter;
    },
    send: value => { res.end(value); return adapter; },
  };
  return adapter;
}

export function createHetznerHandler(env = process.env, overrides = {}) {
  const config = configuration(env);
  const handlers = { contact, ratings, legal, handleAdminSessionRequest, adminGuard: handleAdminProxy, ...overrides };
  return async (req, res) => {
    try {
      if (!req.url?.startsWith('/') || req.url.startsWith('//')
          || req.headersDistinct.host?.length !== 1 || req.headers.host !== config.host
          || req.headersDistinct['x-real-ip']?.length !== 1
          || req.headersDistinct['x-forwarded-proto']?.length !== 1
          || req.headers['x-forwarded-proto'] !== 'https') {
        return response(res, 400, 'Invalid proxy request.');
      }
      const ip = req.headers['x-real-ip'];
      if (typeof ip !== 'string' || !isIP(ip)) return response(res, 400, 'Invalid client address.');
      const url = new URL(req.url, config.origin);
      if (url.origin !== config.origin) return response(res, 400, 'Invalid request target.');
      const path = url.pathname;
      if (path === '/health' && req.method === 'GET') return response(res, 200, 'ok');
      if (req.headers['content-encoding'] && req.headers['content-encoding'] !== 'identity') {
        return response(res, 415, 'Unsupported content encoding.');
      }
      const limit = limits.get(path) ?? 0;
      const bytes = await body(req, limit);
      if (bytes === null) return response(res, 413, 'Request too large.');

      if (path === '/api/admin/session') {
        return await sendWebResponse(res, await handlers.handleAdminSessionRequest(createRequest(req, config, ip, bytes)), req.method);
      }
      if (path === '/admin' || path.startsWith('/admin/') || path === '/admin.html') {
        let nextHeaders;
        const permitted = new Response(null, { status: 204 });
        const result = await handlers.adminGuard(createRequest(req, config, ip, bytes), ({ headers }) => {
          nextHeaders = headers;
          return permitted;
        });
        if (result !== permitted) return await sendWebResponse(res, result, req.method);
        const html = await readFile(config.adminHtml);
        const headers = new Headers(nextHeaders);
        headers.set('Content-Type', 'text/html; charset=utf-8');
        return await sendWebResponse(res, new Response(html, {
          status: 200,
          headers,
        }), req.method);
      }

      const handler = path === '/api/contact' ? handlers.contact : path === '/api/project-ratings' ? handlers.ratings : path === '/api/legal' ? handlers.legal : null;
      if (!handler) return response(res, 404, 'Not found.');
      const headers = { ...req.headers, 'x-vercel-forwarded-for': ip };
      delete headers['x-forwarded-for'];
      delete headers['x-real-ip'];
      const adapted = {
        method: req.method,
        headers,
        url: req.url,
        body: path === '/api/legal' ? bytes : bytes.toString('utf8'),
        socket: { remoteAddress: ip },
      };
      return await handler(adapted, nodeResponse(res));
    } catch (error) {
      console.error('[hetzner] Request failed:', error instanceof Error ? error.name : 'unknown');
      if (!res.headersSent) return response(res, 503, 'Service unavailable.');
      res.destroy();
    }
  };
}

export async function startHetznerServer(env = process.env) {
  const config = configuration(env);
  const server = createServer(createHetznerHandler(env));
  server.requestTimeout = 15000;
  server.headersTimeout = 10000;
  try {
    const existing = await lstat(config.socket);
    if (!existing.isSocket()) throw new Error('Refusing to replace a non-socket path.');
    await unlink(config.socket);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(config.socket, resolve);
  });
  await chmod(config.socket, 0o660);
  console.log('[hetzner] Server listening on private Unix socket.');
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startHetznerServer().catch(error => {
    console.error('[hetzner] Startup failed:', error.message);
    process.exitCode = 1;
  });
}
