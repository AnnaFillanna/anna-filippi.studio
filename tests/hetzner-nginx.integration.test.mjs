import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { request } from 'node:https';
import { request as httpRequest } from 'node:http';
import { cleanupDocker, waitForNginx } from './hetzner-docker.mjs';

const enabled = process.env.RUN_NGINX_TESTS === '1';
const docker = process.env.DOCKER_BIN || 'docker';
const nginxImage = 'nginx@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3';
const nodeImage = 'node@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c';

test('Nginx routes, redirects and admin isolation match the release contracts', { skip: !enabled, timeout: 90000 }, async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'anna-nginx-test-'));
  let container, nodeContainer, volume;
  const command = (...args) => execFileSync(docker, args, { encoding: 'utf8' }).trim();
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(tmp, 'privkey.pem'), '-out', join(tmp, 'fullchain.pem'),
      '-days', '1', '-subj', '/CN=annafilippi.studio'], { stdio: 'ignore' });
    container = command('run', '-d', '-p', '127.0.0.1::443', '-p', '127.0.0.1::80',
      '-v', `${resolve('deploy/hetzner/nginx.conf')}:/etc/nginx/conf.d/default.conf:ro`,
      '-v', `${resolve('deploy/hetzner/anna-studio-proxy.conf')}:/etc/nginx/snippets/anna-studio-proxy.conf:ro`,
      '-v', `${resolve('dist')}:/srv/anna-studio/current/public:ro`,
      '-v', `${resolve('dist/assets')}:/srv/anna-studio/shared/assets:ro`,
      '-v', `${tmp}:/etc/letsencrypt/live/annafilippi.studio:ro`,
      '-v', `${volume = command('volume', 'create')}:/run/anna-studio`,
      nginxImage);
    command('exec', container, 'nginx', '-t');
    waitForNginx(command, container, 443);
    const portText = command('port', container, '443/tcp');
    const port = Number(portText.match(/:(\d+)$/)?.[1]);
    assert.ok(port > 0, 'Docker must publish a loopback test port');
    const httpPort = Number(command('port', container, '80/tcp').match(/:(\d+)$/)?.[1]);
    assert.ok(httpPort > 0, 'Docker must publish a loopback HTTP test port');
    const get = (path, host = 'annafilippi.studio') => new Promise((resolveResponse, reject) => {
      const req = request({
        host: '127.0.0.1', port, path, servername: host, rejectUnauthorized: false,
        headers: { Host: host },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolveResponse({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject);
      req.end();
    });
    const getHttp = path => new Promise((resolveResponse, reject) => {
      const req = httpRequest({ host: '127.0.0.1', port: httpPort, path, headers: { Host: 'www.annafilippi.studio' } }, res => {
        res.resume();
        res.on('end', () => resolveResponse({ status: res.statusCode, headers: res.headers }));
      });
      req.on('error', reject);
      req.end();
    });

    const sitemap = await readFile('dist/sitemap.xml', 'utf8');
    const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => new URL(match[1]).pathname);
    for (const path of paths) {
      const page = await get(path);
      assert.equal(page.status, 200, path);
      assert.ok(page.body.includes(`rel="canonical" href="https://annafilippi.studio${path}"`), path);
      assert.equal(page.headers['x-content-type-options'], 'nosniff');
      const alias = await get(path === '/' ? '/index.html?test=1' : `${path}/index.html?test=1`);
      assert.equal(alias.status, 308, path);
      assert.equal(alias.headers.location, `https://annafilippi.studio${path}?test=1`);
    }
    assert.equal((await get('/sitemap.xml')).status, 200);
    assert.equal((await get('/robots.txt')).status, 200);
    const home = await get('/');
    const asset = home.body.match(/(?:src|href)="(\/assets\/[^"]+)"/)?.[1];
    assert.ok(asset);
    assert.equal((await get(asset)).status, 200);
    const missingAsset = await get('/assets/not-found.js');
    assert.equal(missingAsset.status, 404);
    assert.equal(missingAsset.headers['cache-control'], undefined);
    assert.equal((await get('/unknown-page')).status, 404);
    assert.equal((await get('/insights/unknown-article')).status, 404);
    assert.equal((await get('/admin.html')).status, 404);
    assert.equal((await get('/%61dmin%2ehtml')).status, 404);
    assert.equal((await get('/admin/analytics')).status, 502);
    assert.equal((await get('/api/admin/session')).status, 502);
    assert.equal((await get('/fotografie?test=1')).headers.location, 'https://annafilippi.studio/projekte?test=1');
    assert.equal((await get('/kontakt?test=1', 'www.annafilippi.studio')).headers.location, 'https://annafilippi.studio/kontakt?test=1');
    const httpRedirect = await getHttp('/kontakt?test=1');
    assert.equal(httpRedirect.status, 308);
    assert.equal(httpRedirect.headers.location, 'https://annafilippi.studio/kontakt?test=1');
    assert.equal((await getHttp('/.well-known/acme-challenge/not-found')).status, 404);
    await assert.rejects(get('/', 'attacker.example'));

    command('exec', '--user', 'root', container, 'chown', '101:101', '/run/anna-studio');
    nodeContainer = command('run', '-d', '--network', 'none', '--user', '101:101',
      '-v', `${volume}:/run/anna-studio`,
      '-v', `${resolve('dist-server')}:/release/server:ro`,
      '-v', `${resolve('dist')}:/release/public:ro`,
      '-e', 'PUBLIC_ORIGIN=https://annafilippi.studio',
      '-e', 'SOCKET_PATH=/run/anna-studio/app.sock',
      '-e', 'ADMIN_HTML_PATH=/release/public/admin.html',
      nodeImage, 'node', '/release/server/server.mjs');
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try {
        command('exec', nodeContainer, 'test', '-S', '/run/anna-studio/app.sock');
        ready = true;
        break;
      } catch {
        await new Promise(resolveWait => setTimeout(resolveWait, 100));
      }
    }
    assert.ok(ready, 'Node server must start on the private socket');
    assert.equal(command('exec', nodeContainer, 'stat', '-c', '%a:%u:%g', '/run/anna-studio/app.sock'), '660:101:101');
    const login = await get('/admin/login');
    assert.equal(login.status, 200);
    assert.match(login.body, /admin-root/);
    assert.match(login.headers['cache-control'], /no-store/);
    assert.match(login.headers['x-robots-tag'], /noindex/);
    assert.equal(login.headers['referrer-policy'], 'no-referrer');
    const guard = await get('/admin/analytics');
    assert.equal(guard.status, 303);
    assert.match(guard.headers.location, /^https:\/\/annafilippi\.studio\/admin\/login\?/);
    const session = await get('/api/admin/session');
    assert.equal(session.status, 503);
    assert.equal(session.headers['referrer-policy'], 'no-referrer');
    assert.equal((await get('/api/project-ratings?project=dana')).status, 503);
    assert.equal((await get('/admin.html')).status, 404);
  } finally {
    await cleanupDocker(command, [container, nodeContainer], volume, tmp);
  }
});
