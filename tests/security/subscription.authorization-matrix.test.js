// Module 07 / Sprint 09 — authorization matrix for the plan and subscription API.
//
// Every registered route x every kind of caller is checked against an ORACLE written from the documented rules
// (docs/modules/module-07/AUTHORIZATION.md), not from the implementation:
//
//   anonymous                          -> 401
//   role does not hold the permission  -> 403   (decided before anything is read or written; nothing changes)
//   role holds it                      -> not 401 / 403 / 5xx
//
// The list of routes is READ FROM THE EXPRESS ROUTERS, so adding an endpoint without adding it to this matrix fails the
// "every route is in the matrix" test — a new route can never ship without an authorization decision.
// Methods that are NOT registered (DELETE on a plan, PUT on a subscription…) must answer 404 and change nothing.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const planRouter = src('routes/plan.routes');
const subscriptionRouter = src('routes/subscription.routes');
const subscriptionAdminRouter = src('routes/subscriptionAdmin.routes');

let http;
let w;
let plan; // an active plan with entitlements and a trial
let other; // a second active plan (target of plan changes / assignments)

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});

const reset = async () => {
  await db.clear();
  w = await build();
  plan = await createPlan({ code: 'GROWTH', trialDays: 14 }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  other = await createPlan({ code: 'PRO', trialDays: 14 }, { 'branches.max': 9, 'students.max': 900, 'tutors.max': 90, 'admins.max': 90 });
};
beforeEach(reset);

// ─── the matrix ───────────────────────────────────────────────────────────────
const ACTORS = ['anonymous', 'superAdmin', 'ownerA', 'ownerB', 'adminA1', 'adminNoBranch', 'tutorA1', 'studentA1', 'parentA1'];
const ALL_AUTHENTICATED = ACTORS.filter((a) => a !== 'anonymous');

// who holds each permission (documented rules)
const HOLDERS = {
  'plan.read': ['superAdmin', 'ownerA', 'ownerB'],
  'plan.manage': ['superAdmin'],
  'subscription.read': ['superAdmin', 'ownerA', 'ownerB'],
  'subscription.manage': ['superAdmin'],
  'subscription.start_trial': ['superAdmin', 'ownerA', 'ownerB'],
  'subscription.cancel': ['superAdmin', 'ownerA', 'ownerB'],
  'subscription.request_change': ['ownerA', 'ownerB'],
  'entitlement.read': ALL_AUTHENTICATED,
};

const planBody = () => ({ name: 'Matrix plan', code: 'MATRIX', currency: 'INR', priceMinor: 12300 });

// key = "METHOD /full/path/with/:params"; build() returns what to send
const MATRIX = {
  'GET /api/plans/catalog': { perm: 'plan.read', build: () => ({ path: '/api/plans/catalog' }) },
  'GET /api/plans': { perm: 'plan.read', build: () => ({ path: '/api/plans' }) },
  'POST /api/plans': { perm: 'plan.manage', build: () => ({ path: '/api/plans', body: planBody() }) },
  'GET /api/plans/:planId': { perm: 'plan.read', build: () => ({ path: `/api/plans/${plan._id}` }) },
  'PATCH /api/plans/:planId': { perm: 'plan.manage', build: () => ({ path: `/api/plans/${plan._id}`, body: { name: 'Renamed' } }) },
  'PUT /api/plans/:planId/entitlements': { perm: 'plan.manage', build: () => ({ path: `/api/plans/${plan._id}/entitlements`, body: { entitlements: { 'branches.max': 50 } } }) },
  'POST /api/plans/:planId/activate': { perm: 'plan.manage', build: () => ({ path: `/api/plans/${plan._id}/activate`, body: {} }) },
  'POST /api/plans/:planId/deactivate': { perm: 'plan.manage', build: () => ({ path: `/api/plans/${plan._id}/deactivate`, body: {} }) },
  'POST /api/plans/:planId/archive': { perm: 'plan.manage', build: () => ({ path: `/api/plans/${plan._id}/archive`, body: {} }) },

  'GET /api/subscription': { perm: 'subscription.read', build: () => ({ path: '/api/subscription' }) },
  'GET /api/subscription/events': { perm: 'subscription.read', build: () => ({ path: '/api/subscription/events' }) },
  'GET /api/subscription/entitlements': { perm: 'entitlement.read', build: () => ({ path: '/api/subscription/entitlements' }) },
  'POST /api/subscription/trial': { perm: 'subscription.start_trial', build: () => ({ path: '/api/subscription/trial', body: { planId: String(plan._id) } }) },
  'POST /api/subscription/cancel': { perm: 'subscription.cancel', build: () => ({ path: '/api/subscription/cancel', body: {} }) },
  'POST /api/subscription/revoke-cancellation': { perm: 'subscription.cancel', build: () => ({ path: '/api/subscription/revoke-cancellation', body: {} }) },
  'POST /api/subscription/plan-change-request': { perm: 'subscription.request_change', build: () => ({ path: '/api/subscription/plan-change-request', body: { planId: String(other._id) } }) },
  'POST /api/subscription/assign': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/assign', body: { planId: String(plan._id) } }) },
  'POST /api/subscription/activate': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/activate', body: {} }) },
  'POST /api/subscription/pause': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/pause', body: {} }) },
  'POST /api/subscription/past-due': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/past-due', body: {} }) },
  'POST /api/subscription/renew': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/renew', body: {} }) },
  'POST /api/subscription/expire': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/expire', body: {} }) },
  'POST /api/subscription/change-plan': { perm: 'subscription.manage', build: () => ({ path: '/api/subscription/change-plan', body: { planId: String(other._id) } }) },

  'GET /api/subscriptions': { perm: 'subscription.manage', build: () => ({ path: '/api/subscriptions' }) },
  'GET /api/subscriptions/unsubscribed': { perm: 'subscription.manage', build: () => ({ path: '/api/subscriptions/unsubscribed' }) },
};

// ─── routes, read from the routers ────────────────────────────────────────────
const routesOf = (base, router) =>
  router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) => Object.keys(layer.route.methods).map((m) => `${m.toUpperCase()} ${base}${layer.route.path === '/' ? '' : layer.route.path}`));

const REGISTERED = [
  ...routesOf('/api/plans', planRouter),
  ...routesOf('/api/subscription', subscriptionRouter),
  ...routesOf('/api/subscriptions', subscriptionAdminRouter),
];

// ─── helpers ──────────────────────────────────────────────────────────────────
const actorUser = (actor) => ({
  anonymous: null, superAdmin: w.superAdmin, ownerA: w.ownerA, ownerB: w.ownerB,
  adminA1: w.adminA1, adminNoBranch: w.adminNoBranch, tutorA1: w.tutorA1, studentA1: w.studentA1, parentA1: w.parentA1,
}[actor]);

const send = (actor, method, request) => {
  const headers = actor === 'superAdmin' ? { 'X-Institute-Id': String(w.A._id) } : undefined;
  return http.request(method, request.path, { as: actorUser(actor), body: request.body, headers });
};

/** Everything the API could change, as one comparable string. */
const snapshot = async () =>
  JSON.stringify({
    plans: await Plan.find({}).sort({ _id: 1 }).lean(),
    entitlements: await PlanEntitlement.find({}).sort({ _id: 1 }).lean(),
    subscriptions: await Subscription.find({}).unscoped().sort({ _id: 1 }).lean(),
    events: await SubscriptionEvent.collection.find({}).sort({ _id: 1 }).toArray(),
  });

describe('the matrix covers exactly the registered routes', () => {
  test('every route is in the matrix (a new endpoint needs an authorization decision here)', () => {
    assert.deepEqual([...REGISTERED].sort(), Object.keys(MATRIX).sort());
  });

  test('every permission used by the matrix is a real permission, and the holders are documented', () => {
    const { ALL_PERMISSIONS } = src('authorization/permissions');
    for (const { perm } of Object.values(MATRIX)) assert.ok(ALL_PERMISSIONS.includes(perm), perm);
    for (const perm of Object.keys(HOLDERS)) assert.ok(ALL_PERMISSIONS.includes(perm), perm);
  });
});

describe('every route x every caller', () => {
  for (const [key, entry] of Object.entries(MATRIX)) {
    const [method] = key.split(' ');
    const holders = HOLDERS[entry.perm];

    test(`${key}  [${entry.perm}]`, async () => {
      const denied = ACTORS.filter((a) => a !== 'anonymous' && !holders.includes(a));

      // anonymous: 401, nothing changes
      const before = await snapshot();
      assert.equal((await send('anonymous', method, entry.build())).status, 401, 'anonymous');
      assert.equal(await snapshot(), before, 'anonymous changed something');

      // callers without the permission: 403 and not a byte changed
      for (const actor of denied) {
        const res = await send(actor, method, entry.build());
        assert.equal(res.status, 403, `${actor} should be refused, got ${res.status} ${res.text.slice(0, 120)}`);
        assert.equal(await snapshot(), before, `${actor} was refused but something changed`);
      }

      // callers with it: past the gate, each on a clean world (an earlier caller may have changed state)
      for (const actor of holders) {
        await reset();
        // give institutes a live subscription so lifecycle actions have something to act on
        await provisionSubscription(w.A._id, plan);
        await provisionSubscription(w.B._id, plan);
        const res = await send(actor, method, entry.build());
        assert.ok(![401, 403].includes(res.status) && res.status < 500, `${actor} should pass the gate, got ${res.status} ${res.text.slice(0, 160)}`);
        if (method === 'GET') assert.equal(res.status, 200, `${actor} GET`);
      }
    });
  }
});

describe('methods that are not registered', () => {
  const templates = [...new Set(Object.keys(MATRIX).map((k) => k.split(' ')[1]))];
  const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

  // /api/plans/catalog is also a valid value of /:planId for the methods that route serves (and gets a 400 there):
  // a concrete path is "registered" for a method when ANY registered route of that method would match it
  const isRegistered = (method, concretePath) =>
    REGISTERED.some((key) => {
      const [m, template] = key.split(' ');
      return m === method && new RegExp(`^${template.replace(/:[A-Za-z]+/g, '[^/]+')}$`).test(concretePath);
    });

  test('answer 404 for the platform administrator and change nothing', async () => {
    const before = await snapshot();
    let checked = 0;
    for (const template of templates) {
      const path = template.replace(':planId', String(plan._id));
      for (const method of METHODS) {
        if (isRegistered(method, path)) continue;
        const res = await http.request(method, path, { as: w.superAdmin, body: ['GET', 'DELETE'].includes(method) ? undefined : {}, headers: { 'X-Institute-Id': String(w.A._id) } });
        assert.equal(res.status, 404, `${method} ${template} → ${res.status}`);
        checked += 1;
      }
    }
    assert.ok(checked > 60, `only ${checked} combinations checked`);
    assert.equal(await snapshot(), before);
  });

  test('there is no way to delete a plan or a subscription', async () => {
    for (const path of [`/api/plans/${plan._id}`, '/api/subscription', '/api/subscriptions', '/api/subscription/events']) {
      for (const actor of ['superAdmin', 'ownerA']) {
        const res = await send(actor, 'DELETE', { path });
        assert.equal(res.status, 404, `${actor} DELETE ${path}`);
      }
    }
    assert.equal(await Plan.countDocuments({}), 2);
  });

  test('method-override tricks do not turn a POST into something else', async () => {
    await provisionSubscription(w.A._id, plan);
    const before = await snapshot();
    for (const headers of [{ 'X-HTTP-Method-Override': 'DELETE' }, { 'X-HTTP-Method': 'DELETE' }, { 'X-Method-Override': 'PUT' }]) {
      const res = await http.post(`/api/plans/${plan._id}/archive`, { as: w.ownerA, body: {}, headers });
      assert.equal(res.status, 403, JSON.stringify(headers)); // still evaluated as the POST it is
    }
    const viaQuery = await http.post(`/api/subscription/cancel?_method=DELETE`, { as: w.studentA1, body: {} });
    assert.equal(viaQuery.status, 403);
    assert.equal(await snapshot(), before);
  });
});

describe('credentials', () => {
  test('a forged, expired, malformed or missing token is 401 on every route', async () => {
    const jwt = require(require.resolve('jsonwebtoken', { paths: [require('path').join(__dirname, '../../server')] }));
    const secret = process.env.JWT_SECRET;
    const good = { id: String(w.ownerA._id) };
    const tokens = {
      wrongSecret: jwt.sign(good, 'not-the-secret'),
      expired: jwt.sign(good, secret, { expiresIn: -10 }),
      noneAlg: `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify(good)).toString('base64url')}.`,
      garbage: 'abc.def.ghi',
      empty: '',
    };
    for (const [name, token] of Object.entries(tokens)) {
      for (const [key, entry] of Object.entries(MATRIX)) {
        const [method] = key.split(' ');
        const request = entry.build();
        const res = await http.request(method, request.path, { body: request.body, cookies: { token } });
        assert.equal(res.status, 401, `${name} → ${key}`);
      }
    }
  });

  test('a deactivated user loses access immediately, even with a still-valid token', async () => {
    const { User } = require('../helpers/factories');
    await User.updateOne({ _id: w.ownerA._id }, { status: 'inactive' });
    for (const key of ['GET /api/subscription', 'GET /api/subscription/entitlements', 'GET /api/plans']) {
      const res = await send('ownerA', 'GET', MATRIX[key].build());
      assert.ok([401, 403].includes(res.status), `${key} → ${res.status}`);
    }
  });
});
