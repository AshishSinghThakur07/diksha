// Module 06 / Sprint 09 — adversarial tests: forged credentials, verb/path tampering, injection,
// oversized and confusing payloads, races, and the data-layer guard on Membership.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Membership, User } = require('../helpers/factories');
const { serverRequire } = require('../helpers/server');

const jwt = serverRequire('jsonwebtoken');
const { TenantScopeError } = require('../helpers/server').src('utils/schema/tenantScope');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch, Membership);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

const withCookie = (token) => ({ headers: { Cookie: `token=${token}` } });
const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url');

describe('forged and tampered credentials', () => {
  test('alg=none tokens are rejected', async () => {
    const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ id: String(w.ownerA._id) })}.`;
    assert.equal((await http.get('/api/branches', withCookie(token))).status, 401);
  });

  test('a token signed with the wrong secret is rejected', async () => {
    const token = jwt.sign({ id: String(w.ownerA._id) }, 'not-the-secret', { expiresIn: '1h' });
    assert.equal((await http.get('/api/branches', withCookie(token))).status, 401);
  });

  test('an expired token is rejected', async () => {
    const token = jwt.sign({ id: String(w.ownerA._id) }, process.env.JWT_SECRET, { expiresIn: -10 });
    assert.equal((await http.get('/api/branches', withCookie(token))).status, 401);
  });

  test('a tampered payload (re-pointed at another user) invalidates the signature', async () => {
    const good = jwt.sign({ id: String(w.studentA1._id) }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const [h, , s] = good.split('.');
    const forged = `${h}.${b64({ id: String(w.ownerA._id), exp: Math.floor(Date.now() / 1000) + 3600 })}.${s}`;
    assert.equal((await http.get('/api/branches', withCookie(forged))).status, 401);
  });

  test('a valid token for a user that no longer exists is rejected', async () => {
    const ghost = jwt.sign({ id: '64b64b64b64b64b64b64b64b' }, process.env.JWT_SECRET, { expiresIn: '1h' });
    assert.equal((await http.get('/api/branches', withCookie(ghost))).status, 401);
  });

  test('role / institute claims inside a token are ignored: authority comes from the database', async () => {
    const token = jwt.sign(
      { id: String(w.studentA1._id), role: 'super_admin', roles: ['SUPER_ADMIN'], instituteId: String(w.B._id), isSuperAdmin: true },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );
    const list = await http.get('/api/branches', withCookie(token));
    assert.equal(list.status, 200);
    assert.deepEqual(list.body.data.branches.map((b) => b.id), [String(w.a1._id)]); // still just a student of A
    assert.equal((await http.post('/api/branches', { ...withCookie(token), body: { name: 'Evil', code: 'EVIL' } })).status, 403);
    assert.equal((await http.get(`/api/branches/${w.b1._id}`, withCookie(token))).status, 404);
  });

  test('a bearer header works like the cookie — and grants nothing extra', async () => {
    const token = jwt.sign({ id: String(w.adminA1._id) }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const res = await http.get('/api/branches', { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.branches.map((b) => b.id), [String(w.a1._id)]);
  });
});

describe('verb, path and routing tampering', () => {
  test('there is no way to hard-delete a branch', async () => {
    for (const [method, path] of [
      ['delete', `/api/branches/${w.a2._id}`],
      ['put', `/api/branches/${w.a2._id}`],
      ['post', `/api/branches/${w.a2._id}`],
      ['post', `/api/branches/${w.a2._id}/delete`],
      ['get', `/api/branches/${w.a2._id}/delete`],
      ['delete', '/api/branches'],
    ]) {
      const res = await http[method](path, { as: w.ownerA });
      assert.equal(res.status, 404, `${method.toUpperCase()} ${path}`);
    }
    assert.equal(await Branch.countDocuments({}).unscoped(), 5);
  });

  test('path tricks do not bypass scoping', async () => {
    for (const path of [
      `/api/branches/${w.a1._id}/../${w.b1._id}`,
      `/api/branches/${w.b1._id}%2f..%2f${w.a1._id}`,
      `/api/branches/${w.b1._id}?branchId=${w.a1._id}`,
      `/API/BRANCHES/${w.b1._id}`,
      `/api/branches/${w.b1._id}/`,
      `/api//branches/${w.b1._id}`,
    ]) {
      const res = await http.get(path, { as: w.ownerA });
      assert.ok([400, 404].includes(res.status), `${path} -> ${res.status}`);
      assert.ok(!(res.body && res.body.data), path);
    }
  });

  test('upper-case path variants hit the same guards, not a side door', async () => {
    assert.equal((await http.get('/API/BRANCHES', { as: null })).status, 401);
    assert.equal((await http.get(`/Api/Branches/${w.a1._id}`, { as: null })).status, 401);
  });
});

describe('injection', () => {
  test('operators in route params, query and body never reach the database as operators', async () => {
    const probes = [
      http.get('/api/branches/%7B%22%24ne%22%3Anull%7D', { as: w.ownerA }),
      http.get('/api/branches?status[$ne]=active', { as: w.ownerA }),
      http.get('/api/branches?search[$regex]=.*', { as: w.ownerA }),
      http.get('/api/branches?page[$gt]=0&limit[$gt]=0', { as: w.ownerA }),
      http.get('/api/branches?sort[$natural]=1', { as: w.ownerA }),
      http.post(`/api/branches/${w.a2._id}/members`, { as: w.ownerA, body: { userId: { $ne: null } } }),
      http.post('/api/branches/active', { as: w.ownerA, body: { branchId: { $ne: null } } }),
      http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { name: { $ne: null } } }),
      http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { $set: { instituteId: String(w.B._id) } } }),
      http.patch(`/api/branches/${w.a2._id}`, { as: w.ownerA, body: { address: { $where: 'sleep(1000)' } } }),
      http.get(`/api/branches/${w.a2._id}/member-candidates?search[$ne]=x`, { as: w.ownerA }),
    ];
    for (const res of await Promise.all(probes)) {
      assert.equal(res.status, 400, `${res.status} ${res.text.slice(0, 120)}`);
    }
    assert.equal((await Branch.findById(w.a2._id).byTenant(w.A._id)).name, 'A North');
  });

  test('prototype pollution attempts are inert', async () => {
    const res = await http.get('/api/branches?__proto__[admin]=true&constructor[prototype][admin]=true', { as: w.tutorA1 });
    assert.equal(res.status, 200);
    assert.equal(({}).admin, undefined);
    const post = await http.post('/api/branches', {
      as: w.tutorA1,
      rawBody: '{"name":"x1","code":"X1","__proto__":{"isInstituteWide":true},"constructor":{"prototype":{"role":"SUPER_ADMIN"}}}',
    });
    assert.equal(post.status, 403);
    assert.equal(({}).role, undefined);
  });

  test('urlencoded bodies are validated exactly like JSON (no side channel for protected fields)', async () => {
    const res = await fetch(`${http.baseUrl}/api/branches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: `token=${jwt.sign({ id: String(w.ownerA._id) }, process.env.JWT_SECRET)}` },
      body: new URLSearchParams({ name: 'Form Branch', code: 'FORM1', instituteId: String(w.B._id), 'address[city]': 'X' }).toString(),
    });
    assert.equal(res.status, 400);
    const json = await res.json();
    assert.equal(json.errors.instituteId, 'This field is not allowed.');
    assert.equal(await Branch.countDocuments({ code: 'FORM1' }).unscoped(), 0);
  });
});

describe('payload abuse', () => {
  test('oversized bodies are refused with a generic error', async () => {
    const res = await http.post('/api/branches', { as: w.ownerA, body: { name: 'Big', code: 'BIG', description: 'x'.repeat(20_000) } });
    assert.equal(res.status, 413);
    assert.ok(!/stack|at \w+\.|node_modules/i.test(res.text));
  });

  test('deeply nested and huge-array payloads are rejected, not processed', async () => {
    let nested = { name: 'N', code: 'NEST' };
    nested = { ...nested, address: { city: { a: { b: { c: 1 } } } } };
    assert.equal((await http.post('/api/branches', { as: w.ownerA, body: nested })).status, 400);
    const arr = await http.post('/api/branches', { as: w.ownerA, body: { name: 'Arr', code: 'ARR', address: [1, 2, 3] } });
    assert.equal(arr.status, 400);
  });

  test('unicode / control characters in names are stored as text, never interpreted', async () => {
    const res = await http.post('/api/branches', { as: w.ownerA, body: { name: '<img src=x onerror=alert(1)> शाखा \u0000', code: 'XSS1' } });
    // either accepted as inert text or rejected — never a 5xx
    assert.ok([201, 400].includes(res.status), String(res.status));
    if (res.status === 201) assert.equal(res.body.data.branch.name.includes('<img'), true); // data is returned as JSON text, escaping is the UI's job
  });
});

describe('races', () => {
  test('many concurrent creates with the same code: exactly one wins', async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) => http.post('/api/branches', { as: w.ownerA, body: { name: `Race ${i}`, code: 'RACE' } }))
    );
    const statuses = results.map((r) => r.status).sort();
    assert.equal(statuses.filter((s) => s === 201).length, 1, statuses.join(','));
    assert.ok(statuses.every((s) => s === 201 || s === 409), statuses.join(','));
    assert.equal(await Branch.countDocuments({ code: 'RACE' }).byTenant(w.A._id), 1);
  });

  test('concurrent first-branch creation yields exactly one head office', async () => {
    const { createInstitute, createUser, provisionSubscription } = require('../helpers/factories');
    const empty = await createInstitute();
    await provisionSubscription(empty._id, w.basePlan);
    const owner = await createUser(empty._id, 'owner');
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => http.post('/api/branches', { as: owner, body: { name: `First ${i}`, code: `F${i}` } }))
    );
    assert.ok(results.every((r) => r.status === 201), results.map((r) => r.status).join(','));
    assert.equal(await Branch.countDocuments({ isHeadOffice: true }).byTenant(empty._id), 1);
    assert.equal(await Branch.countDocuments({}).byTenant(empty._id), 6);
  });
});

describe('platform-admin header', () => {
  test('only a single well-formed institute id is accepted', async () => {
    for (const value of ['nope', `${w.B._id},${w.A._id}`, '{"$ne":null}', '0'.repeat(25)]) {
      const res = await http.get('/api/branches', { as: w.superAdmin, headers: { 'X-Institute-Id': value } });
      assert.ok([400, 404].includes(res.status), `${JSON.stringify(value)} -> ${res.status}`);
    }
    const ghost = await http.get('/api/branches', { as: w.superAdmin, headers: { 'X-Institute-Id': '64b64b64b64b64b64b64b64b' } });
    assert.equal(ghost.status, 404);
  });

  test('a deactivated platform admin loses the privilege immediately', async () => {
    await User.updateOne({ _id: w.superAdmin._id }, { $set: { status: 'inactive' } });
    const res = await http.get('/api/branches', { as: w.superAdmin, headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(res.status, 401);
  });

  test('the privilege comes from the stored role: demoting the user removes it', async () => {
    await User.updateOne({ _id: w.superAdmin._id }, { $set: { role: 'student' } });
    const res = await http.get(`/api/branches/${w.b1._id}`, { as: w.superAdmin, headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.ok([403, 404].includes(res.status), String(res.status));
    assert.ok(!(res.body && res.body.data));
  });
});

describe('data layer guard on Membership (grants are tenant-scoped too)', () => {
  test('membership queries without a tenant throw', async () => {
    for (const run of [
      () => Membership.find({}),
      () => Membership.findOne({ userId: w.adminA1._id }),
      () => Membership.updateMany({}, { $set: { status: 'active' } }),
      () => Membership.deleteMany({}),
      () => Membership.countDocuments({}),
      () => Membership.distinct('userId'),
    ]) {
      await assert.rejects(async () => run(), (err) => err instanceof TenantScopeError);
    }
    assert.equal(await Membership.countDocuments({}).unscoped(), 6);
  });

  test('a tenant-scoped membership query cannot see another tenant’s grants', async () => {
    const forA = await Membership.find({}).byTenant(w.A._id).lean();
    assert.ok(forA.every((m) => String(m.instituteId) === String(w.A._id)));
    assert.equal(await Membership.countDocuments({ userId: w.adminB1._id }).byTenant(w.A._id), 0);
  });
});

describe('transport hygiene', () => {
  test('the server does not advertise its framework', async () => {
    const res = await http.get('/api/health');
    assert.equal(res.headers.get('x-powered-by'), null);
  });

  test('CORS allows the platform-admin header for the configured client origin only', async () => {
    const ok = await fetch(`${http.baseUrl}/api/branches`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'x-institute-id' },
    });
    assert.match(ok.headers.get('access-control-allow-headers') || '', /x-institute-id/i);
    assert.equal(ok.headers.get('access-control-allow-origin'), 'http://localhost:5173');
    assert.equal(ok.headers.get('access-control-allow-credentials'), 'true');

    const evil = await fetch(`${http.baseUrl}/api/branches`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' },
    });
    assert.notEqual(evil.headers.get('access-control-allow-origin'), 'https://evil.example');
  });

  test('the current-branch cookie is httpOnly and, in production, secure', async () => {
    const original = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const res = await http.post('/api/branches/active', { as: w.ownerA, body: { branchId: String(w.a1._id) } });
      const cookie = res.headers.getSetCookie().find((c) => c.startsWith('diksha_branch='));
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /Secure/i);
    } finally {
      process.env.NODE_ENV = original;
    }
  });
});
