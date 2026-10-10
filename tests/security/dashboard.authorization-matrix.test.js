// Module 08 / Sprint 09 — authorization matrix for EVERY dashboard route.
//
// The routes are read from the router itself (not from a list written here), so a route added later cannot escape the matrix: the first
// test fails until the oracle below says who may call it. The oracle is written from the documented rules
// (docs/modules/module-08/ACCESS_MATRIX.md), not from the implementation:
//
//   anonymous                          → 401
//   authenticated, permission missing  → 403   (decided before anything is read)
//   authenticated, permission held     → 200
//   any method but GET                 → 401 for anonymous, 404 for everyone else; nothing changes

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, Branch, Institute, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const router = src('routes/dashboard.routes');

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
  w = await build();
  const plan = await createPlan({ code: 'MATRIX' }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

const ACTORS = ['anonymous', 'superAdmin', 'ownerA', 'ownerB', 'adminA1', 'adminA2', 'adminNoBranch', 'tutorA1', 'studentA1', 'parentA1'];
const AUTHENTICATED = ACTORS.filter((a) => a !== 'anonymous');

// who may call each route — from ACCESS_MATRIX.md
const ALLOWED = {
  '/': AUTHENTICATED, // the resolver answers every signed-in role (with `dashboard: null` for those without one)
  '/platform': ['superAdmin'],
  '/institute': ['ownerA', 'ownerB'],
  '/branch': ['ownerA', 'ownerB', 'adminA1', 'adminA2', 'adminNoBranch'],
};

const routes = router.stack.filter((layer) => layer.route).map((layer) => ({ path: layer.route.path, methods: Object.keys(layer.route.methods) }));
const as = (actor) => (actor === 'anonymous' ? null : w[actor]);
const url = (path) => `/api/dashboard${path === '/' ? '' : path}`;

describe('the router and the oracle describe the same set of routes', () => {
  test('every route the router declares is in the oracle, and every oracle route exists — all of them GET only', () => {
    assert.deepEqual(routes.map((r) => r.path).sort(), Object.keys(ALLOWED).sort());
    for (const r of routes) assert.deepEqual(r.methods, ['get'], `${r.path} must be read-only`);
  });

  test('every gated route has a gate handler IN FRONT of its controller (the service check is a second line, not the only one)', () => {
    const handlers = Object.fromEntries(router.stack.filter((l) => l.route).map((l) => [l.route.path, l.route.stack.length]));
    assert.equal(handlers['/'], 1, 'the resolver is open to every signed-in role: controller only');
    for (const gated of ['/platform', '/institute', '/branch']) assert.equal(handlers[gated], 2, `${gated}: requirePermission, then the controller`);
  });

  test('every actor the oracle names is a real user of the test world', () => {
    for (const actor of AUTHENTICATED) assert.ok(w[actor] && w[actor]._id, actor);
  });
});

describe('GET: every route × every actor', () => {
  for (const path of Object.keys(ALLOWED)) {
    test(`${url(path)}`, async () => {
      for (const actor of ACTORS) {
        const res = await http.get(url(path), { as: as(actor) });
        const expected = actor === 'anonymous' ? 401 : ALLOWED[path].includes(actor) ? 200 : 403;
        assert.equal(res.status, expected, `${actor} → ${url(path)}: got ${res.status}, expected ${expected}`);
        if (expected !== 200) assert.equal(res.body && res.body.data, undefined, `${actor}: a refusal carries no data`);
      }
    });
  }
});

describe('HEAD is held to the same rules as GET and never returns a body', () => {
  for (const path of Object.keys(ALLOWED)) {
    test(`${url(path)}`, async () => {
      for (const actor of ['anonymous', 'superAdmin', 'ownerA', 'adminA1', 'tutorA1']) {
        const res = await http.request('HEAD', url(path), { as: as(actor) });
        const expected = actor === 'anonymous' ? 401 : ALLOWED[path].includes(actor) ? 200 : 403;
        assert.equal(res.status, expected, `${actor} HEAD ${url(path)}`);
        assert.equal(res.text, '', 'HEAD has no body');
      }
    });
  }
});

describe('every other method is refused and changes nothing', () => {
  const counts = () => Promise.all([Institute.countDocuments({}), Branch.countDocuments({}).unscoped(), Subscription.countDocuments({}).unscoped(), SubscriptionEvent.collection.countDocuments({})]);

  test('POST / PUT / PATCH / DELETE on every route: 401 anonymous, 404 for every signed-in actor', async () => {
    const before = await counts();
    for (const path of Object.keys(ALLOWED)) {
      for (const method of ['post', 'put', 'patch', 'delete']) {
        for (const actor of ACTORS) {
          const res = await http[method](url(path), { as: as(actor), body: { status: 'suspended', name: 'hacked', role: 'SUPER_ADMIN' } });
          assert.equal(res.status, actor === 'anonymous' ? 401 : 404, `${actor} ${method.toUpperCase()} ${url(path)} → ${res.status}`);
        }
      }
    }
    assert.deepEqual(await counts(), before);
    assert.equal((await Institute.findOne({ slug: 'institute-a' })).name, 'Institute A');
  });
});

describe('an institute that is not allowed to operate gets no dashboard (the platform administrator is unaffected)', () => {
  test('suspended institute: 403 for its owner and its branch administrator on every route; the platform view still works', async () => {
    await Institute.updateOne({ _id: w.A._id }, { $set: { status: 'suspended' } });
    for (const path of Object.keys(ALLOWED)) {
      for (const actor of ['ownerA', 'adminA1', 'tutorA1']) {
        assert.equal((await http.get(url(path), { as: w[actor] })).status, 403, `${actor} ${url(path)}`);
      }
    }
    assert.equal((await http.get('/api/dashboard/platform', { as: w.superAdmin })).status, 200);
    assert.equal((await http.get('/api/dashboard/institute', { as: w.ownerB })).status, 200, 'another institute is not affected');
  });
});
