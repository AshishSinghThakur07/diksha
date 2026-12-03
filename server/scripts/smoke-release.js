const assert = require('node:assert/strict');
const { request: http } = require('node:http');
const { request: https } = require('node:https');

async function smoke(baseUrl, host) {
  const base = new URL(baseUrl);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && base.hostname === '127.0.0.1')) {
    throw new Error('Use an HTTPS release URL or an isolated loopback address.');
  }
  const transport = base.protocol === 'https:' ? https : http;
  const get = (path) => new Promise((resolve, reject) => {
    const req = transport(new URL(path, base), { timeout: 5000, headers: { accept: 'text/html, application/json', ...(host && { host }) } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('HTTP smoke request timed out.')));
    req.on('error', reject);
    req.end();
  });
  for (const path of ['/api/live', '/api/ready']) {
    const probe = await get(path);
    assert.equal(probe.status, 200, path);
    assert.equal(JSON.parse(probe.body).success, true);
    assert.match(probe.headers['cache-control'], /no-store/);
  }
  const home = await get('/');
  assert.equal(home.status, 200);
  assert.match(home.body, /DIKSHA/);
  assert.match(home.body, /<link rel="canonical"/);
  assert.match(home.headers['content-security-policy'], /script-src 'self'/);
  assert.match(home.headers['strict-transport-security'], /max-age=/);
  const sitemap = await get('/sitemap.xml');
  assert.equal(sitemap.status, 200);
  assert.match(sitemap.body, /\/support<\/loc>/);
  const account = await get('/auth/login');
  assert.equal(account.headers['x-robots-tag'], 'noindex, nofollow');
  const session = await get('/api/auth/me');
  assert.equal(session.status, 401);
  assert.match(session.headers['cache-control'], /no-store/);
  const manifest = await get('/manifest.json');
  assert.equal(manifest.status, 200);
  const { icons, display } = JSON.parse(manifest.body);
  assert.equal(display, 'standalone');
  for (const { src } of icons) {
    const icon = await get(src);
    assert.equal(icon.status, 200, src);
    assert.match(icon.headers['content-type'], /image\/png/);
  }
  assert.equal((await get('/sw.js')).status, 200);
  assert.equal((await get('/api/unavailable-release-smoke-path')).status, 404);
  console.log('Release smoke passed: PostgreSQL readiness, CSP, canonical and private pages, PWA files, and authentication.');
}

if (require.main === module) {
  smoke(process.argv[2], process.argv[3]).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { smoke };
