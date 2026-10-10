// tests/security/cors.origin.test.js
// A browser origin that is not on the allow-list is refused with a clean 403 — not an unhandled 500 —
// and is never granted permission to read the response. Requests without an Origin header (curl,
// server-to-server, same-origin) and the configured client origin keep working.

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

const { startApp } = require('../helpers/api-client');

const FOREIGN = 'https://evil.test';
const ALLOWED = 'http://localhost:5173';

let app;

const get = (path, headers = {}, method = 'GET') =>
  fetch(`${app.baseUrl}${path}`, { method, headers }).then(async (res) => ({
    status: res.status,
    headers: res.headers,
    text: await res.text(),
  }));

describe('CORS origin allow-list', () => {
  before(async () => {
    app = await startApp();
  });

  after(async () => {
    await app.close();
  });

  it('a request from a foreign origin is a 403 (not a 500)', async () => {
    const res = await get('/api/health', { Origin: FOREIGN });
    assert.equal(res.status, 403);
    const body = JSON.parse(res.text);
    assert.equal(body.success, false);
    assert.equal(body.code, 'FORBIDDEN');
  });

  it('the refusal is generic: it does not echo the origin and leaks no stack or internals', async () => {
    const res = await get('/api/health', { Origin: FOREIGN });
    assert.ok(!res.text.includes(FOREIGN), res.text);
    assert.ok(!/stack|\bat\s+\S+\s+\(|node_modules|server[\\/]src|CORS/i.test(res.text), res.text);
  });

  it('a foreign origin is granted no permission to read the response', async () => {
    const res = await get('/api/health', { Origin: FOREIGN });
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
  });

  it('a preflight from a foreign origin is refused the same way', async () => {
    const res = await get(
      '/api/health',
      { Origin: FOREIGN, 'Access-Control-Request-Method': 'GET' },
      'OPTIONS'
    );
    assert.equal(res.status, 403);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  });

  it('a request with no Origin header still works', async () => {
    const res = await get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(JSON.parse(res.text).success, true);
  });

  it('the configured client origin is allowed and may use credentials', async () => {
    const res = await get('/api/health', { Origin: ALLOWED });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), ALLOWED);
    assert.equal(res.headers.get('access-control-allow-credentials'), 'true');
  });
});
