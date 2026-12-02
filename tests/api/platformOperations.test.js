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

test('Modules 41 and 45 manage institute access and append an attributed event', async () => {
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

test('Modules 42 and 43 gate white-labelled workspace access on TXT, CNAME, and HTTPS', async (context) => {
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

test('Module 44 sums paid SaaS invoices and exports GST in INR minor units', async () => {
  const { A, ownerA, superAdmin } = world;
  const id = String(A._id);
  await pool().query(`INSERT INTO saas_invoices (institute_id, subscription_id, plan_id, plan_name, billing_interval,
    quoted_period_end, service_start, service_end, currency, subtotal_minor, cgst_minor, local_tax_minor, igst_minor,
    tax_rate_bps, seller, buyer, status, invoice_number, created_by, paid_at)
    SELECT s.institute_id, s.id, s.plan_id, 'World plan', 'monthly', '2026-05-01', '2026-05-01', '2026-06-01',
      'INR', 12345, 1111, 1111, 0, 1800, '{}', '{}', 'paid', '2026-0001', $2, '2026-04-30T23:59:59Z'
    FROM subscriptions s WHERE s.institute_id = $1`, [id, String(ownerA._id)]);
  const path = '/api/platform/analytics';
  const params = '?from=2026-04-01&to=2026-05-31';
  const platform = { as: superAdmin };
  assert.equal((await http.get(path, { as: ownerA })).status, 403);
  const report = await http.get(path + params, platform);
  assert.equal(report.status, 200, report.text);
  assert.deepEqual(report.body.data.totals, { settled: 1, net: 12345, gst: 2222, gross: 14567 });
  assert.deepEqual(report.body.data.months.map(({ month, settled }) => [month, settled]), [['2026-04', 1], ['2026-05', 0]]);
  assert.equal(report.body.data.subscriptions.active, 3);
  const csv = await http.get(path + '.csv' + params, platform);
  assert.equal(csv.status, 200, csv.text);
  assert.match(csv.headers.get('content-type'), /^text\/csv/);
  assert.match(csv.text, /2026-04,1,12345,2222,14567/);
  assert.equal((await http.get(path + '?from=2026-02-31&to=2026-05-31', platform)).status, 400);
});
