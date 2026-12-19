import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { request } from 'node:https';
import { cleanupDocker, waitForNginx } from './hetzner-docker.mjs';

const enabled = process.env.RUN_NGINX_TESTS === '1';
const docker = process.env.DOCKER_BIN || 'docker';
const nginxImage = 'nginx@sha256:8eb04fe3b385090e9aa02961f77398ad09b6bf33ab07f6669a5bb7acce22c0d3';
const nodeImage = 'node@sha256:da569d43a16b0fb87cfd57abdbf55e8bf7175a19683ebca4328bbddb68061a4c';

test('staging enforces TLS, authentication and noindex on static, admin and API routes', { skip: !enabled, timeout: 90000 }, async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'anna-staging-test-'));
  let nginx, node, volume;
  const command = (...args) => execFileSync(docker, args, { encoding: 'utf8' }).trim();
  try {
    const config = await readFile('deploy/hetzner/staging/nginx.conf', 'utf8');
    assert.match(config, /listen 127\.0\.0\.1:8443 ssl;/);
    await writeFile(join(tmp, 'nginx.conf'), config.replace('listen 127.0.0.1:8443 ssl;', 'listen 8443 ssl;'));
    await writeFile(join(tmp, 'openssl.cnf'), '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=staging.annafilippi.studio\n[ext]\nsubjectAltName=DNS:staging.annafilippi.studio\n');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes',
      '-keyout', join(tmp, 'privkey.pem'), '-out', join(tmp, 'fullchain.pem'), '-days', '1',
      '-config', join(tmp, 'openssl.cnf')], { stdio: 'ignore' });
    const passwordFile = execFileSync('htpasswd', ['-nbB', 'test-user', 'test-only-password'], { encoding: 'utf8' });
    await writeFile(join(tmp, 'htpasswd'), passwordFile);
    volume = command('volume', 'create');
    nginx = command('run', '-d', '-p', '127.0.0.1::8443',
      '-v', `${join(tmp, 'nginx.conf')}:/etc/nginx/conf.d/default.conf:ro`,
      '-v', `${resolve('deploy/hetzner/staging/anna-staging-proxy.conf')}:/etc/nginx/snippets/anna-staging-proxy.conf:ro`,
      '-v', `${resolve('dist')}:/srv/anna-studio-staging/current/public:ro`,
      '-v', `${tmp}:/etc/anna-studio-staging/tls:ro`,
      '-v', `${join(tmp, 'htpasswd')}:/etc/anna-studio-staging/htpasswd:ro`,
      '-v', `${volume}:/run/anna-staging`, nginxImage);
    command('exec', nginx, 'nginx', '-t');
    waitForNginx(command, nginx, 8443);
    const port = Number(command('port', nginx, '8443/tcp').match(/:(\d+)$/)?.[1]);
    assert.ok(port);
    const cert = await readFile(join(tmp, 'fullchain.pem'));
    const get = (path, authorization) => new Promise((resolveResponse, reject) => {
      const req = request({
        host: '127.0.0.1', port, path, servername: 'staging.annafilippi.studio', ca: cert,
        headers: {
          Host: 'staging.annafilippi.studio:8443',
          ...(authorization ? { Authorization: authorization } : {}),
        },
      }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolveResponse({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject);
      req.end();
    });
    const auth = `Basic ${Buffer.from('test-user:test-only-password').toString('base64')}`;
    for (const path of ['/', '/sitemap.xml', '/admin/login', '/admin/analytics', '/admin.html', '/api/admin/session', '/unknown']) {
      const denied = await get(path);
      assert.equal(denied.status, 401, path);
      assert.match(denied.headers['x-robots-tag'], /noindex/);
      assert.match(denied.headers['cache-control'], /no-store/);
    }
    assert.equal((await get('/', 'Basic dGVzdC11c2VyOndyb25n')).status, 401);
    const page = await get('/', auth);
    assert.equal(page.status, 200);
    assert.match(page.headers['x-robots-tag'], /noindex/);
    assert.match(page.headers['cache-control'], /no-store/);
    assert.equal((await get('/admin.html', auth)).status, 404);
    assert.equal((await get('/%61dmin%2ehtml', auth)).status, 404);
    assert.equal((await get('/admin/login', auth)).status, 502);

    command('exec', '--user', 'root', nginx, 'chown', '101:101', '/run/anna-staging');
    node = command('run', '-d', '--network', 'none', '--user', '101:101',
      '-v', `${volume}:/run/anna-staging`,
      '-v', `${resolve('dist-server')}:/release/server:ro`,
      '-v', `${resolve('dist')}:/release/public:ro`,
      '-e', 'PUBLIC_ORIGIN=https://staging.annafilippi.studio:8443',
      '-e', 'SOCKET_PATH=/run/anna-staging/app.sock',
      '-e', 'ADMIN_HTML_PATH=/release/public/admin.html',
      '-e', 'CONTACT_ENABLED=false', '-e', 'PROJECT_RATINGS_ENABLED=false',
      nodeImage, 'node', '/release/server/server.mjs');
    let ready = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      try { command('exec', node, 'test', '-S', '/run/anna-staging/app.sock'); ready = true; break; }
      catch { await new Promise(resolveWait => setTimeout(resolveWait, 100)); }
    }
    assert.ok(ready);
    const login = await get('/admin/login', auth);
    assert.equal(login.status, 200);
    assert.match(login.body, /admin-root/);
    assert.match(login.headers['x-robots-tag'], /noindex/);
    const guard = await get('/admin/analytics', auth);
    assert.equal(guard.status, 303);
    assert.match(guard.headers.location, /^https:\/\/staging\.annafilippi\.studio:8443\/admin\/login\?/);
    assert.equal((await get('/api/admin/session', auth)).status, 503);
    assert.equal((await get('/api/project-ratings?project=dana', auth)).status, 503);
    assert.equal((await get('/api/legal?type=impressum', auth)).status, 503);
  } finally {
    await cleanupDocker(command, [nginx, node], volume, tmp);
  }
});
