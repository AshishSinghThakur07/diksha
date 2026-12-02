// Module 08 / Sprint 03 — role-aware routing over HTTP: the server decides which dashboard applies, every dashboard endpoint checks its own
// permission, and nothing the browser sends (role, institute, header, cookie, query) can change whose dashboard it is.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, Branch, Institute, User, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const clock = src('subscription/clock');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent, Branch);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  clock.resetClock();
  w = await build();
  const plan = await createPlan({ code: 'GROWTH' }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
});
afterEach(() => clock.resetClock());

const get = (path, as, extra = {}) => http.get(path, { as, ...extra });
const ENDPOINTS = ['platform', 'institute', 'branch'];

describe('the entry: which dashboard applies to me?', () => {
  const cases = [
    ['superAdmin', 'platform', '/platform/dashboard'],
    ['ownerA', 'institute', '/institute/dashboard'],
    ['ownerB', 'institute', '/institute/dashboard'],
    ['adminA1', 'branch', '/branch/dashboard'],
    ['adminA2', 'branch', '/branch/dashboard'],
    ['adminNoBranch', 'branch', '/branch/dashboard'],
  ];
  for (const [actor, dashboard, path] of cases) {
    test(`${actor} → ${dashboard}`, async () => {
      const res = await get('/api/dashboard', w[actor]);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data, { dashboard, path, role: res.body.data.role, reason: null });
      // the answer is consistent: the endpoint it names is open to this caller
      assert.equal((await get(`/api/dashboard/${dashboard}`, w[actor])).status, 200);
    });
  }

  for (const actor of ['tutorA1', 'studentA1', 'parentA1']) {
    test(`${actor} has no administrator dashboard (200, dashboard: null — the client keeps its existing placeholder)`, async () => {
      const res = await get('/api/dashboard', w[actor]);
      assert.equal(res.status, 200);
      assert.deepEqual([res.body.data.dashboard, res.body.data.path, res.body.data.reason], [null, null, 'ROLE_NOT_SUPPORTED']);
    });
  }

  test('anonymous callers and bad credentials are 401 on every dashboard route', async () => {
    for (const path of ['/api/dashboard', ...ENDPOINTS.map((e) => `/api/dashboard/${e}`)]) {
      assert.equal((await http.get(path)).status, 401, path);
      assert.equal((await http.get(path, { cookies: { token: 'garbage' } })).status, 401, path);
    }
  });

  test('the answer is always `no-store`: personal data is never kept by a browser, proxy or service worker', async () => {
    for (const path of ['/api/dashboard', '/api/dashboard/institute']) {
      const res = await get(path, w.ownerA);
      assert.equal(res.headers.get('cache-control'), 'no-store', path);
    }
  });

  test('resolving is idempotent and read-only (the client can refresh or retry without side effects)', async () => {
    const before = await Promise.all([Subscription.countDocuments({}).unscoped(), Branch.countDocuments({}).unscoped(), SubscriptionEvent.collection.countDocuments({})]);
    const first = (await get('/api/dashboard', w.ownerA)).body;
    const second = (await get('/api/dashboard', w.ownerA)).body;
    assert.deepEqual(first, second);
    for (let i = 0; i < 3; i += 1) await get('/api/dashboard/institute', w.ownerA);
    const after = await Promise.all([Subscription.countDocuments({}).unscoped(), Branch.countDocuments({}).unscoped(), SubscriptionEvent.collection.countDocuments({})]);
    assert.deepEqual(after, before);
  });
});

describe('every dashboard endpoint checks its own permission', () => {
  const allowed = {
    platform: ['superAdmin'],
    institute: ['ownerA', 'ownerB'],
    branch: ['ownerA', 'ownerB', 'adminA1', 'adminA2', 'adminNoBranch'],
  };
  const actors = ['superAdmin', 'ownerA', 'ownerB', 'adminA1', 'adminA2', 'adminNoBranch', 'tutorA1', 'studentA1', 'parentA1'];

  for (const endpoint of ENDPOINTS) {
    test(`/api/dashboard/${endpoint}: 200 for ${allowed[endpoint].join(', ')}; 403 for everyone else`, async () => {
      for (const actor of actors) {
        const res = await get(`/api/dashboard/${endpoint}`, w[actor]);
        if (allowed[endpoint].includes(actor)) assert.equal(res.status, 200, `${actor}: ${res.text.slice(0, 120)}`);
        else assert.equal(res.status, 403, `${actor} got ${res.status}`);
      }
    });
  }

  test('a refused caller learns nothing: the 403 body is the generic refusal', async () => {
    const res = await get('/api/dashboard/platform', w.ownerA);
    assert.equal(res.status, 403);
    assert.ok(!/institute|branch|subscription|count/i.test(res.body.message || ''), res.text);
    assert.equal(res.body.data, undefined);
  });

  test('the only methods are GET: everything else is a 404 and changes nothing', async () => {
    for (const path of ['/api/dashboard', ...ENDPOINTS.map((e) => `/api/dashboard/${e}`)]) {
      for (const method of ['post', 'put', 'patch', 'delete']) {
        const res = await http[method](path, { as: w.superAdmin, body: {} });
        assert.equal(res.status, 404, `${method} ${path}`);
      }
    }
  });
});

describe('nothing the browser sends can change whose dashboard it is', () => {
  test('role, institute and subscription claims in the query, headers and cookies are ignored', async () => {
    const claims = {
      headers: { 'X-Role': 'SUPER_ADMIN', 'X-Institute-Id': String(w.B._id), 'X-Dashboard': 'platform', Authorization: 'Bearer forged' },
      cookies: { role: 'super_admin', instituteId: String(w.B._id), plan: 'enterprise' },
    };
    const qs = `?role=SUPER_ADMIN&institute=${w.B._id}&instituteId=${w.B._id}&dashboard=platform&status=active&plan=enterprise&limit=999`;
    const entry = await get(`/api/dashboard${qs}`, w.ownerA, claims);
    assert.equal(entry.body.data.dashboard, 'institute');
    assert.equal((await get(`/api/dashboard/platform${qs}`, w.ownerA, claims)).status, 403);
    const own = await get(`/api/dashboard/institute${qs}`, w.ownerA, claims);
    assert.equal(own.status, 200);
    assert.equal(own.body.data.institute.name, 'Institute A');
    assert.ok(!own.text.includes('Institute B'));
  });

  test('X-Institute-Id (the platform support header) is never honoured by a dashboard — not even for the platform administrator', async () => {
    const header = (value) => ({ headers: { 'X-Institute-Id': value } });
    // the platform dashboard does not care about it (a malformed value cannot break it) …
    for (const value of ['nope', '', '{"$ne":1}', String(w.A._id), String(w.B._id)]) {
      const res = await get('/api/dashboard/platform', w.superAdmin, header(value));
      assert.equal(res.status, 200, JSON.stringify(value));
    }
    // … and it can never turn the platform view into a view of a tenant
    for (const endpoint of ['institute', 'branch']) {
      assert.equal((await get(`/api/dashboard/${endpoint}`, w.superAdmin, header(String(w.A._id)))).status, 403, endpoint);
    }
    assert.equal((await get('/api/dashboard', w.superAdmin, header(String(w.A._id)))).body.data.dashboard, 'platform');
    // an institute administrator naming another institute still gets their own
    const res = await get('/api/dashboard/institute', w.ownerB, header(String(w.A._id)));
    assert.equal(res.body.data.institute.name, 'Institute B');
  });

  test('the active-branch cookie is a hint: followed inside the caller\'s scope, ignored outside it', async () => {
    const hint = (id) => ({ cookies: { diksha_branch: String(id) } });
    assert.equal((await get('/api/dashboard/branch', w.ownerA, hint(w.a2._id))).body.data.branch.name, 'A North');
    assert.equal((await get('/api/dashboard/branch', w.ownerA)).body.data.branch.name, 'A Main'); // no hint → head office
    for (const bad of [w.b1._id, 'nope', '000000000000000000000000', '{"$ne":1}']) {
      assert.equal((await get('/api/dashboard/branch', w.ownerA, hint(bad))).body.data.branch.name, 'A Main', String(bad)); // ignored
    }
    assert.equal((await get('/api/dashboard/branch', w.adminA1, hint(w.a2._id))).body.data.branch.name, 'A Main'); // not granted: ignored
  });

  test('?branch= is validated: malformed 400, outside the tenant or the branch scope 404 (the same answer as a missing branch)', async () => {
    const q = (v) => `/api/dashboard/branch?branch=${v}`;
    assert.equal((await get(q(w.a3._id), w.ownerA)).body.data.branch.name, 'A South');
    for (const bad of ['nope', '123', encodeURIComponent('{"$ne":1}'), `${w.a1._id}x`]) assert.equal((await get(q(bad), w.ownerA)).status, 400, bad);
    for (const arrayish of ['branch[$ne]=x', `branch=${w.a1._id}&branch=${w.a2._id}`, 'branch[]=x']) {
      assert.equal((await get(`/api/dashboard/branch?${arrayish}`, w.ownerA)).status, 400, arrayish);
    }
    const missing = await get(q('64b64b64b64b64b64b64b64b'), w.adminA1);
    const sibling = await get(q(w.a2._id), w.adminA1);
    const foreign = await get(q(w.b1._id), w.ownerA);
    assert.deepEqual([missing.status, sibling.status, foreign.status], [404, 404, 404]);
    assert.equal(missing.text, sibling.text);
    assert.equal(missing.text, foreign.text);
  });
});

describe('missing, invalid or unusable organization context fails safely', () => {
  test('a suspended institute is refused everywhere, without data', async () => {
    await Institute.updateOne({ _id: w.A._id }, { status: 'suspended' });
    for (const path of ['/api/dashboard', '/api/dashboard/institute', '/api/dashboard/branch']) {
      const res = await get(path, w.ownerA);
      assert.equal(res.status, 403, path);
      assert.equal(res.body.data, undefined);
    }
    assert.equal((await get('/api/dashboard/branch', w.adminA1)).status, 403);
    // other institutes and the platform are unaffected
    assert.equal((await get('/api/dashboard', w.ownerB)).status, 200);
    assert.equal((await get('/api/dashboard/platform', w.superAdmin)).status, 200);
  });

  test('a user whose institute no longer exists is a 404 — never a crash and never someone else\'s data', async (t) => {
    await assert.rejects(Institute.deleteOne({ _id: w.B._id }).exec(), { code: '23503' });
    t.mock.method(Institute.collection, 'findOne', async () => null);
    for (const path of ['/api/dashboard', '/api/dashboard/institute']) assert.equal((await get(path, w.ownerB)).status, 404, path);
  });

  test('a deactivated user loses the dashboard immediately, even with a still-valid token', async () => {
    await User.updateOne({ _id: w.ownerA._id }, { status: 'inactive' });
    for (const path of ['/api/dashboard', '/api/dashboard/institute']) assert.ok([401, 403].includes((await get(path, w.ownerA)).status), path);
  });

  test('a branch administrator with no branch gets an explained empty state, not an error', async () => {
    const res = await get('/api/dashboard/branch', w.adminNoBranch);
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.data.branch, res.body.data.reason], [null, 'NO_BRANCH_ASSIGNED']);
  });

  test('an institute without branches: the institute dashboard still works, the branch dashboard explains', async () => {
    await Branch.deleteMany({ instituteId: w.A._id }).unscoped();
    assert.equal((await get('/api/dashboard/institute', w.ownerA)).status, 200);
    const branch = await get('/api/dashboard/branch', w.ownerA);
    assert.deepEqual([branch.status, branch.body.data.branch, branch.body.data.reason], [200, null, 'NO_BRANCHES']);
  });

  test('a role the platform does not recognise resolves to nothing', async (t) => {
    await assert.rejects(User.collection.updateOne({ _id: w.ownerA._id }, { $set: { role: 'wizard' } }), { code: '23514' });
    const original = User.collection.findOne.bind(User.collection);
    t.mock.method(User.collection, 'findOne', async (...args) => {
      const user = await original(...args);
      return user && { ...user, role: 'wizard' };
    });
    const res = await get('/api/dashboard', w.ownerA);
    assert.ok([200, 403].includes(res.status));
    if (res.status === 200) assert.equal(res.body.data.dashboard, null);
    assert.equal((await get('/api/dashboard/institute', w.ownerA)).status, 403);
  });
});
