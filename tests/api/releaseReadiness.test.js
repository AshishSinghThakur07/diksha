const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const { validateRuntime, databaseOptions } = src('config/runtime');
const { verifyApplied } = require('../../server/scripts/postgres-migrate');
const { reconcileAnnouncements } = src('jobs/announcementScheduler');
let app;
let world;

before(async () => {
  await db.connect();
  app = await api.start();
  world = await build();
});

after(async () => {
  await app.stop();
  await db.disconnect();
});

test('readiness probes PostgreSQL and operational metrics require a platform account', async () => {
  const live = await app.get('/api/live');
  const ready = await app.get('/api/ready');
  assert.equal(live.status, 200);
  assert.equal(ready.status, 200);
  assert.match(ready.headers.get('x-request-id'), /^[a-f0-9-]{36}$/);
  assert.match(ready.headers.get('cache-control'), /no-store/);
  assert.equal(ready.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await app.get('/api/platform/operations', { as: world.ownerA })).status, 403);
  const status = await app.get('/api/platform/operations', { as: world.superAdmin });
  assert.equal(status.status, 200, status.text);
  assert.ok(status.body.data.requests.completed >= 3);
  await verifyApplied(db.mongoose.connection.pool);
});

test('auth throttling is shared in PostgreSQL and returns a retry interval', async () => {
  const body = { email: 'does-not-exist@example.test', password: 'not-a-matching-password' };
  const result = await Promise.all(Array.from({ length: 13 }, () => app.post('/api/auth/login', { body })));
  assert.equal(result.filter((response) => response.status === 401).length, 12);
  const limited = result.find((response) => response.status === 429);
  assert.ok(limited);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
  assert.equal(limited.body.code, 'RATE_LIMITED');
  const { rows } = await db.mongoose.connection.pool.query('SELECT bucket_key FROM auth_rate_limits');
  assert.deepEqual(rows.map(({ bucket_key }) => bucket_key.length), [64, 64]);
});

test('an unsafe cross-site navigation without a trusted origin is refused', async () => {
  const result = await app.post('/api/auth/logout', { as: world.ownerA, headers: { 'Sec-Fetch-Site': 'cross-site' } });
  assert.equal(result.status, 403);
  assert.match(result.headers.get('cache-control'), /no-store/);
});

test('the background announcement sweep claims due rows from each institute once', async () => {
  const pool = db.mongoose.connection.pool;
  await pool.query(`INSERT INTO announcements (institute_id, title, content, status, scheduled_at)
    SELECT id, 'Release worker fixture', 'Isolated QA announcement', 'scheduled', now() - interval '5 minutes'
    FROM institutes WHERE id = ANY($1::text[])`, [[String(world.A._id), String(world.B._id)]]);
  assert.deepEqual(await reconcileAnnouncements(), { publishedCount: 2, expiredCount: 0, errors: 0 });
  assert.deepEqual(await reconcileAnnouncements(), { publishedCount: 0, expiredCount: 0, errors: 0 });
  const { rows } = await pool.query("SELECT DISTINCT institute_id FROM announcement_events WHERE type = 'PUBLISHED'");
  assert.equal(rows.length, 2);
});

test('production validates HTTPS, TLS, proxy addresses and secret placeholders', () => {
  const env = {
    NODE_ENV: 'production', JWT_SECRET: 'unit-fixture-release-secret-is-long-enough',
    CLIENT_URL: 'https://diksha.example.test', DATABASE_URL: 'postgresql://runtime@pg.example.test/diksha',
  };
  assert.equal(validateRuntime({ ...env, TRUST_PROXY: '172.20.0.3/32' }).port, 5000);
  assert.equal(new URL(databaseOptions(env.DATABASE_URL, env).connectionString).searchParams.get('sslmode'), 'verify-full');
  assert.throws(() => validateRuntime({ ...env, CLIENT_URL: 'http://diksha.example.test' }), /HTTPS/);
  assert.throws(() => validateRuntime({ ...env, JWT_SECRET: 'demo-known' }), /production secret/);
  assert.throws(() => validateRuntime({ ...env, TRUST_PROXY: 'true' }), /proxy IP/);
  assert.throws(() => validateRuntime({ ...env, DATABASE_URL: env.DATABASE_URL + '?sslmode=disable' }), /TLS/);
});
