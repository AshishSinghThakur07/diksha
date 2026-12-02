const { before, after, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { request } = require('node:http');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const domains = src('services/platform/domains');
const { generateToken } = src('utils/jwt');
const audit = '/api/platform/audit';
const workspace = '/api/workspace';
const institutes = '/api/platform/institutes';
const pool = () => db.mongoose.connection.pool;
let http;
let world;

function fromHostname(path, hostname, user, forwardedHost, origin = `https://${hostname}`) {
  const headers = { Host: hostname, 'X-Forwarded-Host': forwardedHost };
  if (origin) headers.Origin = origin;
  if (user) headers.Authorization = `Bearer ${generateToken(String(user._id))}`;
  return new Promise((resolve, reject) => {
    const req = request(http.baseUrl + path, { headers }, (res) => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text), text, headers: res.headers }));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  await db.connect();
  http = await api.start();
  process.env.DIKSHA_PUBLIC_HOSTS = 'console.diksha.example';
  process.env.DIKSHA_CUSTOM_DOMAIN_TARGET = 'edge.diksha.example';
});
after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  world = await build({ subscriptions: true });
});

test('Modules 41 and 42 manage institute access and append an attributed event', async () => {
  const { A, P, ownerA, superAdmin } = world;
  const platform = { as: superAdmin };
  const detail = `${institutes}/${A._id}`;
  const list = await http.get(`${institutes}?search=Institute%20A&status=active`, platform);
  assert.equal(list.status, 200, list.text);
  assert.deepEqual(list.body.data.items.map((item) => item.id), [String(A._id)]);
  assert.equal(list.body.data.items[0].plan_name, 'World plan');
  assert.equal((await http.get(detail, { as: ownerA })).status, 403);
  const info = await http.get(detail, platform);
  assert.equal(info.body.data.active_branches, 3);
  assert.ok(info.body.data.allowedStatuses.includes('suspended'));
  const request = { ...platform, body: { status: 'suspended', expectedStatus: 'active', reason: 'Operator review requested' } };
  const password = 'DikshaTest@12345';
  ownerA.password = password;
  await ownerA.save();
  const change = await http.patch(`${detail}/status`, request);
  assert.equal(change.status, 200, change.text);
  assert.equal(change.body.data.status, 'suspended');
  assert.equal((await http.patch(`${detail}/status`, request)).status, 409);
  assert.equal((await http.patch(`${institutes}/${P._id}/status`, request)).status, 409);
  assert.equal((await http.get('/api/auth/me', { as: ownerA })).status, 403);
  assert.equal((await http.post('/api/auth/login', { body: { email: ownerA.email, password } })).status, 403);
  assert.equal((await http.get(audit, { as: ownerA })).status, 403);
  const events = await http.get(`${audit}?instituteId=${A._id}&type=institute.status`, platform);
  assert.equal(events.status, 200, events.text);
  assert.equal(events.body.data.items.length, 1);
  assert.equal(events.body.data.items[0].actor_name, superAdmin.fullName);
  assert.deepEqual(events.body.data.items[0].detail, { from: 'active', to: 'suspended', reason: request.body.reason });
  await assert.rejects(pool().query('DELETE FROM platform_events'), { code: '55000' });
});

test('Modules 43 and 44 gate white-labelled workspace access on TXT, CNAME, HTTPS, and plan', async (context) => {
  const { A, ownerA, ownerB, superAdmin, tutorA1 } = world;
  const owner = { as: ownerA };
  const target = process.env.DIKSHA_CUSTOM_DOMAIN_TARGET;
  const host = 'learn.institute-a.in';
  let records = [];
  let aliases = [];
  let expires = null;
  context.mock.method(domains.network, 'txt', async (name) => {
    assert.equal(name, `_diksha-verification.${host}`);
    return records;
  });
  context.mock.method(domains.network, 'cname', async () => aliases);
  context.mock.method(domains.network, 'certificate', async (hostname, dialTarget) => {
    assert.equal(hostname, host);
    assert.equal(dialTarget, target);
    return expires;
  });
  const brand = { displayName: 'Institute A Academy', accentColor: '#4831A2', logoUrl: 'https://assets.school.in/mark.webp' };
  assert.equal((await http.put(`${workspace}/branding`, { as: tutorA1, body: brand })).status, 403);
  assert.equal((await http.put(`${workspace}/branding`, { ...owner, body: brand })).status, 403);
  const grant = await http.put(`${institutes}/${A._id}/entitlements/white_label.enabled`, {
    as: superAdmin, body: { value: true, reason: 'Enable institute branding' },
  });
  assert.equal(grant.status, 200, grant.text);
  const saved = await http.put(`${workspace}/branding`, { ...owner, body: brand });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.data.accentColor, '#4831a2');
  assert.equal((await http.get(`${workspace}/branding`, { as: ownerB })).body.data.displayName, 'Institute B');
  assert.equal((await http.get(`${workspace}/branding`, { as: tutorA1 })).body.data.displayName, brand.displayName);
  assert.equal((await http.put(`${workspace}/branding`, { ...owner, body: { ...brand, logoUrl: 'http://example.com/logo.svg' } })).status, 400);

  const request = await http.post(`${workspace}/domain`, { ...owner, body: { hostname: host.toUpperCase() } });
  assert.equal(request.status, 200, request.text);
  const domain = request.body.data;
  assert.equal(domain.hostname, host);
  assert.equal(domain.status, 'awaiting_dns');
  assert.equal(domain.cnameTarget, target);
  assert.equal((await http.get(`${workspace}/domain`, { as: ownerB })).body.data.domain, null);
  const getDomainStatus = async () => {
    const result = await http.post(`${workspace}/domain/verify`, owner);
    assert.equal(result.status, 200, result.text);
    await pool().query("UPDATE institute_domains SET last_checked_at = now() - interval '20 seconds' WHERE institute_id = $1", [String(A._id)]);
    return result.body.data.status;
  };
  assert.equal(await getDomainStatus(), 'awaiting_dns');
  records = [[domain.txtValue.slice(0, 18), domain.txtValue.slice(18)]];
  assert.equal(await getDomainStatus(), 'awaiting_routing');
  aliases = [target + '.'];
  assert.equal(await getDomainStatus(), 'awaiting_tls');
  expires = new Date(Date.now() + 86400000);
  assert.equal(await getDomainStatus(), 'ready');

  const centralHost = process.env.DIKSHA_PUBLIC_HOSTS;
  const customBrand = await fromHostname('/api/public/branding', host, null, centralHost);
  assert.equal(customBrand.body.data?.displayName, brand.displayName, customBrand.text);
  assert.equal(customBrand.headers['access-control-allow-origin'], `https://${host}`);
  assert.equal((await fromHostname('/api/auth/me', host, ownerA, centralHost, 'https://other.in')).status, 403);
  assert.equal((await fromHostname('/api/auth/me', host, ownerA, centralHost)).status, 200);
  assert.equal((await fromHostname('/api/auth/me', host, ownerB, centralHost)).status, 403);
  assert.equal((await fromHostname(audit, host, superAdmin, centralHost)).status, 403);
  const forwarded = await fromHostname('/api/public/branding', centralHost, null, host, '');
  assert.equal(forwarded.body.data, null);
  await pool().query("UPDATE institute_domains SET last_checked_at = now() - interval '49 hours' WHERE institute_id = $1", [String(A._id)]);
  assert.equal((await fromHostname('/api/auth/me', host, ownerA, centralHost)).status, 403);
  assert.equal((await http.get(`${workspace}/domain`, owner)).body.data.domain.status, 'recheck_required');
  assert.equal((await http.delete(`${workspace}/domain`, owner)).status, 204);
  const events = await http.get(audit, { as: superAdmin });
  assert.equal(events.status, 200, events.text);
  assert.ok(events.body.data.items.some((item) => item.event_type === 'domain.removed'));
  assert.ok(!events.text.includes(domain.txtValue));
});

test('Module 45 sums paid SaaS invoices and exports GST in INR minor units', async () => {
  const { A, ownerA, superAdmin } = world;
  const id = String(A._id);
  await pool().query(`INSERT INTO saas_invoices (institute_id, subscription_id, plan_id, plan_name, billing_interval,
    quoted_period_end, service_start, service_end, currency, subtotal_minor, cgst_minor, local_tax_minor, igst_minor,
    tax_rate_bps, seller, buyer, status, invoice_number, created_by, paid_at)
    SELECT s.institute_id, s.id, s.plan_id, 'World plan', 'monthly', '2026-05-01', '2026-05-01', '2026-06-01',
      'INR', 12345, 1111, 1111, 0, 1800, '{}', '{}', 'paid', '2026-0001', $2, '2026-04-30T23:59:59Z'
    FROM subscriptions s WHERE s.institute_id = $1`, [id, String(ownerA._id)]);
  await pool().query(`INSERT INTO subscription_events (institute_id, subscription_id, type, to_status, actor_type, created_at)
    SELECT institute_id, id, 'TRIAL_STARTED', 'trialing', 'system', '2026-04-10'
    FROM subscriptions WHERE institute_id = $1`, [id]);
  const { rows: [checkout] } = await pool().query(`INSERT INTO gateway_checkouts
    (institute_id, invoice_id, created_by, merchant_id, amount_minor, currency, expires_at)
    SELECT institute_id, id, created_by, 'test_refund_merchant', 313, 'INR', now() + interval '1 day'
    FROM saas_invoices WHERE institute_id = $1 RETURNING id`, [id]);
  await pool().query(`INSERT INTO gateway_captures (institute_id, merchant_id, provider_payment_id, checkout_id,
      amount_minor, currency, captured_at, status, resolved_by, resolved_at, refund_reference)
    VALUES ($1, 'test_refund_merchant', 'test_payment', $2, 313, 'INR', '2026-04-30T23:59:59Z',
      'refunded', $3, '2026-05-01T02:00:00Z', 'test_refund')`, [id, checkout.id, String(superAdmin._id)]);
  const path = '/api/platform/analytics';
  const params = '?from=2026-04-01&to=2026-05-31';
  const platform = { as: superAdmin };
  assert.equal((await http.get(path, { as: ownerA })).status, 403);
  const report = await http.get(path + params, platform);
  assert.equal(report.status, 200, report.text);
  assert.deepEqual(report.body.data.totals, { settled: 1, net: 12345, gst: 2222, gross: 14567 });
  assert.deepEqual(report.body.data.months.map(({ month, settled }) => [month, settled]), [['2026-04', 1], ['2026-05', 0]]);
  assert.equal(report.body.data.subscriptions.active, 2);
  assert.deepEqual(report.body.data.recurring, { mrr: 199800, arr: 2397600 });
  assert.equal(report.body.data.growth.trials_started, 1);
  assert.equal(report.body.data.growth.trials_converted, 1);
  assert.equal(report.body.data.refunded, 313);
  const csv = await http.get(path + '.csv' + params, platform);
  assert.equal(csv.status, 200, csv.text);
  assert.match(csv.headers.get('content-type'), /^text\/csv/);
  assert.match(csv.text, /2026-04,1,12345,2222,14567/);
  assert.match(csv.text, /2026-05,0,0,0,0,1,313/);
  assert.equal((await http.get(path + '?from=2026-02-31&to=2026-05-31', platform)).status, 400);
});

test('usage reports suppress small groups and disabling collection clears markers', async () => {
  const { superAdmin } = world;
  const platform = { as: superAdmin };
  const configuration = '/api/platform/configuration';
  const update = (collectUsage) => http.put(configuration, {
    ...platform, body: { domainChallengeHours: 72, collectUsage, reason: 'Verify privacy controls' },
  });
  assert.equal((await http.get(configuration, platform)).body.data.collectUsage, false);
  assert.equal((await update(true)).status, 200);
  await pool().query(`INSERT INTO platform_usage_daily (usage_date, institute_id, feature)
    SELECT (now() AT TIME ZONE 'UTC')::date, id, 'classes' FROM institutes`);
  const path = '/api/platform/analytics';
  assert.deepEqual((await http.get(path, platform)).body.data.engagement, []);
  const { rows } = await pool().query(`INSERT INTO institutes (name, slug)
    VALUES ('Second fixture', 'usage-second'), ('Third fixture', 'usage-third') RETURNING id`);
  await pool().query(`INSERT INTO platform_usage_daily (usage_date, institute_id, feature)
    SELECT (now() AT TIME ZONE 'UTC')::date, id, 'classes' FROM institutes WHERE id = ANY($1::text[])`,
  [rows.map(({ id }) => id)]);
  assert.deepEqual((await http.get(path, platform)).body.data.engagement, [
    { feature: 'classes', institutes: 5, institute_days: 5 },
  ]);
  assert.equal((await update(false)).status, 200);
  assert.deepEqual((await http.get(path, platform)).body.data.engagement, []);
  const data = await pool().query('SELECT 1 FROM platform_usage_daily');
  assert.equal(data.rowCount, 0);
});

test('old sessions stay revoked after reactivation and activation checks institute overrides', async () => {
  const { A, ownerA, superAdmin } = world;
  const detail = `${institutes}/${A._id}`;
  const platform = { as: superAdmin };
  const original = { headers: { Authorization: `Bearer ${generateToken(String(ownerA._id))}` } };
  assert.equal((await http.get('/api/auth/me', original)).status, 200);
  const endpoint = `${detail}/revoke-sessions`;
  assert.equal((await http.post(endpoint, { as: ownerA, body: { reason: 'Owner requested review' } })).status, 403);
  const revoked = await http.post(endpoint, { ...platform, body: { reason: 'Remove old workspace sessions' } });
  assert.equal(revoked.status, 200, revoked.text);
  assert.equal((await http.get('/api/auth/me', original)).body.code, 'SESSION_REVOKED');
  const newSession = { headers: { Authorization: `Bearer ${generateToken(String(ownerA._id))}` } };
  assert.equal((await http.get('/api/auth/me', newSession)).status, 200);
  const status = `${detail}/status`;
  const block = await http.patch(status, { ...platform, body: { status: 'suspended', expectedStatus: 'active', reason: 'Review plan limits' } });
  assert.equal(block.status, 200, block.text);
  const limit = `${detail}/entitlements/branches.max`;
  const lowered = await http.put(limit, { ...platform, body: { value: 1, reason: 'Apply a revised branch limit' } });
  assert.equal(lowered.status, 200, lowered.text);
  const restore = { ...platform, body: { status: 'active', expectedStatus: 'suspended', reason: 'Restore workspace access' } };
  assert.equal((await http.patch(status, restore)).status, 409);
  assert.equal((await http.put(`/api/institutes/${A._id}`, { ...platform, body: { status: 'active' } })).status, 409);
  const inherited = await http.put(limit, { ...platform, body: { inherit: true, reason: 'Restore the plan default' } });
  assert.equal(inherited.status, 200, inherited.text);
  const activated = await http.patch(status, restore);
  assert.equal(activated.status, 200, activated.text);
  assert.equal((await http.get('/api/auth/me', newSession)).body.code, 'SESSION_REVOKED');
  assert.equal((await http.get('/api/auth/me', { as: ownerA })).status, 200);
});

test('a platform policy sets challenge expiry and expired proof can be renewed once', async () => {
  const { A, ownerA, superAdmin } = world;
  const settings = '/api/platform/configuration';
  assert.equal((await http.put(settings, { as: ownerA, body: { domainChallengeHours: 1, collectUsage: false, reason: 'Shorten policy' } })).status, 403);
  const configured = await http.put(settings, { as: superAdmin, body: { domainChallengeHours: 1, collectUsage: false, reason: 'Use shorter DNS expiry' } });
  assert.equal(configured.status, 200, configured.text);
  const path = `${workspace}/domain`;
  const owner = { as: ownerA };
  const requested = await http.post(path, { ...owner, body: { hostname: 'classes.institute-a.in' } });
  assert.equal(requested.status, 200, requested.text);
  assert.ok(new Date(requested.body.data.challengeExpiresAt).getTime() < Date.now() + 3601000);
  assert.equal((await http.post(path + '/renew-challenge', owner)).status, 409);
  await pool().query("UPDATE institute_domains SET challenge_expires_at = now() - interval '1 hour' WHERE institute_id = $1", [String(A._id)]);
  assert.equal((await http.post(path + '/verify', owner)).status, 409);
  const renewed = await http.post(path + '/renew-challenge', owner);
  assert.equal(renewed.status, 200, renewed.text);
  assert.notEqual(renewed.body.data.txtValue, requested.body.data.txtValue);
  assert.equal((await http.post(path + '/renew-challenge', owner)).status, 409);
});

test('managed branding is public only once attached and reset detaches the image', async () => {
  const { A, B, ownerA, ownerB, superAdmin } = world;
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=', 'base64');
  const multipart = new globalThis.FormData();
  multipart.append('category', 'institute_branding');
  multipart.append('accessLevel', 'public_branding');
  multipart.append('file', new globalThis.Blob([image], { type: 'image/png' }), 'mark.png');
  const uploaded = await fetch(http.baseUrl + '/api/files/upload', {
    method: 'POST', headers: { Authorization: `Bearer ${generateToken(String(ownerA._id))}` }, body: multipart,
  });
  const upload = await uploaded.json();
  assert.equal(uploaded.status, 201, JSON.stringify(upload));
  const logoFileId = upload.data.file._id;
  const asset = '/api/public/branding-assets/' + logoFileId;
  assert.equal((await http.get(asset)).status, 404);
  const brand = { displayName: 'Institute A Visual', accentColor: '#3456bb', logoUrl: '', logoFileId, faviconFileId: logoFileId };
  const foreign = await http.put(`${institutes}/${B._id}/branding`, { as: superAdmin, body: brand });
  assert.equal(foreign.status, 400, foreign.text);
  const granted = await http.put(`${institutes}/${A._id}/entitlements/white_label.enabled`, {
    as: superAdmin, body: { value: true, reason: 'Grant managed branding access' },
  });
  assert.equal(granted.status, 200, granted.text);
  const saved = await http.put(`${workspace}/branding`, { as: ownerA, body: brand });
  assert.equal(saved.status, 200, saved.text);
  assert.equal(saved.body.data.faviconUrl, asset);
  const published = await http.get(asset);
  assert.equal(published.status, 200, published.text);
  assert.match(published.headers.get('content-type'), /^image\/png/);
  assert.equal((await http.get(`${workspace}/branding`, { as: ownerB })).body.data.logoUrl, '');
  assert.equal((await http.delete('/api/files/' + logoFileId, { as: ownerA })).status, 409);
  assert.equal((await http.delete(`${workspace}/branding`, { as: ownerA })).body.data.displayName, 'Institute A');
  assert.equal((await http.get(asset)).status, 404);
});
