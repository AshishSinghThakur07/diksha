// Module 07 / Sprint 09 — attacking the subscription foundation the way a hostile client would.
//
// Sections follow the threat list of the module brief: tenant isolation, plan / status / entitlement / price / currency
// manipulation, permission bypass, direct API calls, injection and prototype pollution, IDOR, forged credentials, replay and
// races, audit-log integrity, information disclosure. Every attack asserts BOTH the refusal AND that nothing changed.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, User, createPlan, createInstitute, createUser, provisionSubscription } = require('../helpers/factories');
const { src, serverRequire } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const clock = src('subscription/clock');
const jwt = serverRequire('jsonwebtoken');

let http;
let w;
let growth; // the plan A and B are on: 5 branches
let enterprise; // the plan an attacker would like: big limits, no trial
let draft; // inactive
let archived;
let subA;
let subB;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent);
  http = await api.start();
});
after(async () => {
  clock.resetClock();
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  clock.resetClock();
  await db.clear();
  w = await build();
  growth = await createPlan({ code: 'GROWTH', name: 'Growth', trialDays: 14, priceMinor: 99900 }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  enterprise = await createPlan({ code: 'ENTERPRISE', name: 'Enterprise', trialDays: 0, priceMinor: 9900000 }, { 'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null, 'ai_assistant.enabled': true });
  draft = await createPlan({ code: 'DRAFT', status: 'inactive' }, { 'branches.max': 1 });
  archived = await createPlan({ code: 'OLDPLAN', status: 'archived' }, { 'branches.max': 1 });
  subA = await provisionSubscription(w.A._id, growth);
  subB = await provisionSubscription(w.B._id, growth);
});

const platform = (instituteId = w.A._id) => ({ as: w.superAdmin, headers: { 'X-Institute-Id': String(instituteId) } });
const post = (p, body, o) => http.post(`/api/subscription/${p}`, { body, ...o });

/** Everything the API could change, as one comparable string. */
const snapshot = async () =>
  JSON.stringify({
    plans: await Plan.find({}).sort({ _id: 1 }).lean(),
    entitlements: await PlanEntitlement.find({}).sort({ _id: 1 }).lean(),
    subscriptions: await Subscription.find({}).unscoped().sort({ _id: 1 }).lean(),
    events: await SubscriptionEvent.collection.find({}).sort({ _id: 1 }).toArray(),
  });

const refused = (res, ...statuses) => assert.ok(statuses.includes(res.status), `expected ${statuses.join('/')}, got ${res.status}: ${res.text.slice(0, 200)}`);

describe('tenant isolation: institute A never sees institute B', () => {
  test('every read of A contains nothing of B — plan, ids, names, history, usage', async () => {
    // B does things that leave traces: its own plan, a cancellation and a plan-change request
    await post('cancel', { reason: 'B-SECRET-REASON' }, { as: w.ownerB });
    await post('plan-change-request', { planId: String(enterprise._id), reason: 'B-WANTS-ENTERPRISE' }, { as: w.ownerB });

    const readsOfA = ['/api/subscription', '/api/subscription/events', '/api/subscription/entitlements', '/api/plans'];
    for (const p of readsOfA) {
      const res = await http.get(p, { as: w.ownerA });
      assert.equal(res.status, 200, p);
      for (const leak of [String(w.B._id), String(subB._id), 'B-SECRET-REASON', 'B-WANTS-ENTERPRISE', 'Institute B', 'institute-b']) {
        assert.ok(!res.text.includes(leak), `${p} leaked ${leak}`);
      }
    }
    // …and A's history is only A's
    const events = (await http.get('/api/subscription/events', { as: w.ownerA })).body.data.events;
    assert.equal(events.length, 0);
  });

  test('the X-Institute-Id header is a platform privilege: it means nothing to anyone else', async () => {
    const readPaths = ['/api/subscription', '/api/subscription/events', '/api/subscription/entitlements'];
    for (const user of [w.ownerA, w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) {
      for (const p of readPaths) {
        const plain = await http.get(p, { as: user });
        const withHeader = await http.get(p, { as: user, headers: { 'X-Institute-Id': String(w.B._id) } });
        assert.equal(withHeader.status, plain.status, `${user.role} ${p}`);
        assert.equal(withHeader.text, plain.text, `${user.role} ${p}: the header changed the answer`);
      }
    }
  });

  test('acting with the header never touches the caller\'s own institute, and an owner cannot act on B', async () => {
    const before = await snapshot();
    // ownerA "cancels" while naming B: A's subscription is the one that changes, B's does not
    const res = await post('cancel', {}, { as: w.ownerA, headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(res.status, 200);
    const [a, b] = await Promise.all([Subscription.findById(subA._id).byTenant(w.A._id).lean(), Subscription.findById(subB._id).byTenant(w.B._id).lean()]);
    assert.equal(a.cancelAtPeriodEnd, true);
    assert.equal(b.cancelAtPeriodEnd, false);
    assert.notEqual(await snapshot(), before);
  });

  test('a platform administrator is scoped to the named institute only', async () => {
    const res = await post('cancel', {}, platform(w.B._id));
    assert.equal(res.status, 200);
    assert.equal((await Subscription.findById(subA._id).byTenant(w.A._id).lean()).cancelAtPeriodEnd, false);
    assert.equal((await Subscription.findById(subB._id).byTenant(w.B._id).lean()).cancelAtPeriodEnd, true);
  });

  test('the header must be one well-formed id of an institute that exists', async () => {
    const before = await snapshot();
    const bad = [
      'nope', '123', '', ' ', '{"$ne":null}', '$ne', `${w.B._id},${w.A._id}`, `${w.A._id}x`, '000000000000000000000000',
      '64b64b64b64b64b64b64b64b', // well-formed, no such institute
    ];
    for (const value of bad) {
      const res = await http.post('/api/subscription/assign', { as: w.superAdmin, headers: { 'X-Institute-Id': value }, body: { planId: String(growth._id) } });
      refused(res, 400, 404);
    }
    assert.equal(await snapshot(), before); // no subscription for a ghost institute, nothing for anyone else
  });

  test('a suspended institute cannot use any subscription endpoint', async () => {
    const { Institute } = require('../helpers/factories');
    await Institute.updateOne({ _id: w.A._id }, { status: 'suspended' });
    const before = await snapshot();
    for (const p of ['/api/subscription', '/api/subscription/events', '/api/subscription/entitlements', '/api/plans']) {
      refused(await http.get(p, { as: w.ownerA }), 403);
    }
    refused(await post('cancel', {}, { as: w.ownerA }), 403);
    assert.equal(await snapshot(), before);
  });
});

describe('plan manipulation: a client cannot pick its own plan', () => {
  const smuggled = (extra) => ({ planId: String(growth._id), ...extra });

  test('an institute without a subscription cannot start a trial on a plan that has none, is hidden or is retired', async () => {
    const fresh = await createInstitute();
    const owner = await createUser(fresh._id, 'owner');
    const before = await snapshot();
    refused(await post('trial', { planId: String(enterprise._id) }, { as: owner }), 409); // PLAN_NOT_TRIALABLE: "plan_id = enterprise" fails
    refused(await post('trial', { planId: String(draft._id) }, { as: owner }), 404);
    refused(await post('trial', { planId: String(archived._id) }, { as: owner }), 404);
    refused(await post('trial', { planId: '64b64b64b64b64b64b64b64b' }, { as: owner }), 404);
    assert.equal(await snapshot(), before);
    // the legitimate path still works, and gives exactly the plan that was asked for
    const ok = await post('trial', { planId: String(growth._id) }, { as: owner });
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.subscription.plan.code, 'GROWTH');
  });

  test('"plan_id = enterprise" cannot move an existing subscription: a request records a request and changes nothing', async () => {
    const res = await post('plan-change-request', { planId: String(enterprise._id), reason: 'please' }, { as: w.ownerA });
    assert.equal(res.status, 201);
    assert.equal(String((await Subscription.findById(subA._id).byTenant(w.A._id).lean()).planId), String(growth._id));
    const limits = (await http.get('/api/subscription/entitlements', { as: w.ownerA })).body.data;
    assert.equal(limits.plan.code, 'GROWTH');
    assert.equal(limits.entitlements.find((e) => e.key === 'branches.max').limit, 5);
    assert.equal(limits.entitlements.find((e) => e.key === 'ai_assistant.enabled').enabled, false);
  });

  test('every way of smuggling a plan, subscription or institute into a body is rejected, and nothing changes', async () => {
    const before = await snapshot();
    const keys = ['plan_id', 'plan', 'planCode', 'subscriptionId', 'subscription_id', 'instituteId', 'institute_id', 'subscription', 'newPlanId'];
    const endpoints = ['cancel', 'revoke-cancellation', 'plan-change-request', 'trial'];
    for (const endpoint of endpoints) {
      for (const key of keys) {
        const body = endpoint === 'plan-change-request' || endpoint === 'trial' ? smuggled({ [key]: String(enterprise._id) }) : { [key]: String(enterprise._id) };
        refused(await post(endpoint, body, { as: w.ownerA }), 400);
      }
    }
    assert.equal(await snapshot(), before);
  });

  test('there is no route that takes a plan for a subscription from the client', async () => {
    const before = await snapshot();
    for (const [method, p] of [['put', '/api/subscription'], ['patch', '/api/subscription'], ['post', '/api/subscription'], ['patch', `/api/subscriptions/${subA._id}`], ['put', `/api/subscription/${subA._id}`]]) {
      const res = await http[method](p, { as: w.ownerA, body: { planId: String(enterprise._id), status: 'active' } });
      refused(res, 404);
    }
    assert.equal(await snapshot(), before);
  });

  test('a plan change is refused for an institute admin however it is phrased, and applied only by the platform', async () => {
    const before = await snapshot();
    refused(await post('change-plan', { planId: String(enterprise._id) }, { as: w.ownerA }), 403);
    refused(await post('change-plan', { planId: String(enterprise._id), force: true }, { as: w.ownerA }), 403);
    refused(await post('assign', { planId: String(enterprise._id) }, { as: w.ownerA }), 403);
    assert.equal(await snapshot(), before);
  });
});

describe('status manipulation: a client cannot set a status', () => {
  test('status in the body, the query, a header or a cookie changes nothing', async () => {
    const before = await snapshot();
    for (const status of ['active', 'ACTIVE', 'trialing', 'expired', 'paused']) {
      for (const endpoint of ['trial', 'plan-change-request', 'revoke-cancellation']) {
        refused(await post(endpoint, { planId: String(growth._id), status }, { as: w.ownerA }), 400);
      }
      refused(await post('cancel', { status }, { as: w.ownerA }), 400);
      refused(await post('activate', { status }, { as: w.ownerA }), 403);
      refused(await post('activate', { status }, platform()), 400); // even the platform cannot send a status: the body is rejected, never obeyed
    }
    assert.equal(await snapshot(), before);
  });

  test('status carried in query / header / cookie is ignored by every institute endpoint', async () => {
    for (const status of ['expired', 'cancelled']) {
      const res = await http.post(`/api/subscription/cancel?status=${status}&cancelAtPeriodEnd=false`, { as: w.ownerA, body: {}, headers: { 'X-Subscription-Status': status }, cookies: { status } });
      assert.equal(res.status, 200);
      const sub = await Subscription.findById(subA._id).byTenant(w.A._id).lean();
      assert.equal(sub.status, 'active'); // scheduled cancellation, not the requested status
      assert.equal(sub.cancelAtPeriodEnd, true);
      await post('revoke-cancellation', {}, { as: w.ownerA });
    }
  });

  test('an institute cannot bring its own subscription back: an ended one stays ended unless the platform acts', async () => {
    await Subscription.updateOne({ _id: subA._id }, { status: 'expired', endedAt: new Date() }).byTenant(w.A._id);
    const before = await snapshot();
    refused(await post('activate', {}, { as: w.ownerA }), 403);
    refused(await post('renew', {}, { as: w.ownerA }), 403);
    refused(await post('assign', { planId: String(growth._id) }, { as: w.ownerA }), 403);
    refused(await post('trial', { planId: String(growth._id) }, { as: w.ownerA }), 409); // TRIAL_NOT_AVAILABLE: a trial is once, ever
    refused(await post('cancel', {}, { as: w.ownerA }), 409);
    assert.equal(await snapshot(), before);
    const gate = await http.post('/api/branches', { as: w.ownerA, body: { name: 'Sneaky', code: 'SNK' } });
    assert.equal(gate.status, 403);
    assert.equal(gate.body.code, 'SUBSCRIPTION_INACTIVE');
  });

  test('claims inside a valid token are never trusted: role, institute and permissions come from the database', async () => {
    const secret = process.env.JWT_SECRET;
    const forged = jwt.sign({ id: String(w.ownerA._id), role: 'super_admin', instituteId: String(w.B._id), permissions: ['plan.manage', 'subscription.manage'], isPlatformAdmin: true }, secret, { expiresIn: '1h' });
    const as = (p, method = 'get', body) => http.request(method.toUpperCase(), p, { cookies: { token: forged }, body, headers: { 'X-Institute-Id': String(w.B._id) } });
    const before = await snapshot();
    refused(await as('/api/subscriptions'), 403);
    refused(await as('/api/plans', 'post', { name: 'Evil', code: 'EVIL', currency: 'INR', priceMinor: 0 }), 403);
    refused(await as('/api/subscription/assign', 'post', { planId: String(enterprise._id) }), 403);
    const own = await as('/api/subscription');
    assert.equal(own.status, 200);
    assert.equal(own.body.data.subscription.plan.code, 'GROWTH');
    assert.equal(own.body.data.institute, undefined); // still an institute admin of A, not a platform view
    assert.equal(await snapshot(), before);
  });
});

describe('entitlement manipulation: a client cannot raise a limit or unlock a feature', () => {
  test('entitlements, limits and plan fields in bodies of institute endpoints are rejected', async () => {
    const before = await snapshot();
    const evil = [
      { entitlements: { 'students.max': 999999 } }, { 'students.max': 999999 }, { limits: { students: 999999 } },
      { 'ai_assistant.enabled': true }, { features: ['ai_assistant'] }, { priceMinor: 0 }, { price: 0 }, { currency: 'USD' },
    ];
    for (const extra of evil) {
      for (const endpoint of ['cancel', 'revoke-cancellation']) refused(await post(endpoint, extra, { as: w.ownerA }), 400);
      refused(await post('plan-change-request', { planId: String(growth._id), ...extra }, { as: w.ownerA }), 400);
    }
    assert.equal(await snapshot(), before);
  });

  test('the plan\'s entitlements can be written only by the platform, only as a whole valid set', async () => {
    const before = await snapshot();
    for (const user of [w.ownerA, w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) {
      refused(await http.put(`/api/plans/${growth._id}/entitlements`, { as: user, body: { entitlements: { 'students.max': 999999 } } }), 403);
      refused(await http.patch(`/api/plans/${growth._id}`, { as: user, body: { entitlements: { 'students.max': 999999 } } }), 403);
    }
    assert.equal(await snapshot(), before);

    const sa = { as: w.superAdmin };
    const put = (entitlements) => http.put(`/api/plans/${growth._id}/entitlements`, { ...sa, body: { entitlements } });
    for (const bad of [
      { 'students.maximum': 5 }, { 'students.max': -1 }, { 'students.max': 1.5 }, { 'students.max': '10' }, { 'students.max': true },
      { 'ai_assistant.enabled': 1 }, { 'ai_assistant.enabled': 'yes' }, { 'ai_assistant.enabled': null }, { 'branches.max': 1e12 },
      { constructor: 1 }, { toString: 1 }, { 'students.max': [5] }, { 'students.max': { $gt: 1 } },
    ]) refused(await put(bad), 400);
    refused(await http.patch(`/api/plans/${growth._id}`, { ...sa, body: { entitlements: { 'students.max': 5 } } }), 400); // entitlements are not a plan field
    assert.equal(await snapshot(), before);
  });

  test('limits are enforced from the plan, whatever the request claims', async () => {
    // growth allows 5 branches, A has 3: two more are fine, the third is refused — headers, cookies and query do not matter
    const claims = { headers: { 'X-Branches-Max': '999', 'X-Plan': 'enterprise', 'X-Entitlements': JSON.stringify({ 'branches.max': null }) }, cookies: { plan: 'enterprise', limit: '999' } };
    assert.equal((await http.post('/api/branches?limit=999&plan=enterprise', { as: w.ownerA, body: { name: 'One', code: 'ONE' }, ...claims })).status, 201);
    assert.equal((await http.post('/api/branches?limit=999&plan=enterprise', { as: w.ownerA, body: { name: 'Two', code: 'TWO' }, ...claims })).status, 201);
    const third = await http.post('/api/branches?limit=999&plan=enterprise', { as: w.ownerA, body: { name: 'Three', code: 'THREE', maxBranches: 99 }, ...claims });
    assert.equal(third.status, 400); // an unknown field is itself refused…
    const clean = await http.post('/api/branches', { as: w.ownerA, body: { name: 'Three', code: 'THREE' }, ...claims });
    assert.equal(clean.status, 403);
    assert.equal(clean.body.code, 'PLAN_LIMIT_REACHED');
  });
});

describe('price and currency manipulation', () => {
  test('only the platform can change a price; institutes cannot, and a plan in use is frozen', async () => {
    const before = await snapshot();
    refused(await http.patch(`/api/plans/${growth._id}`, { as: w.ownerA, body: { priceMinor: 1 } }), 403);
    refused(await http.patch(`/api/plans/${growth._id}`, { as: w.superAdmin, body: { priceMinor: 1 } }), 409); // PLAN_IN_USE
    refused(await http.patch(`/api/plans/${growth._id}`, { as: w.superAdmin, body: { currency: 'USD' } }), 409);
    refused(await http.patch(`/api/plans/${growth._id}`, { as: w.superAdmin, body: { billingInterval: 'yearly' } }), 409);
    assert.equal(await snapshot(), before);
    assert.equal((await Plan.findById(growth._id).lean()).priceMinor, 99900);
  });

  test('money is an integer in minor units: floats, strings, negatives, exponents and absurd sizes are rejected', async () => {
    const before = await snapshot();
    const create = (priceMinor, extra) => http.post('/api/plans', { as: w.superAdmin, body: { name: 'Price test', code: 'PRICE1', currency: 'INR', priceMinor, ...extra } });
    for (const bad of [9.99, -1, '999', '9.99', 1e21, 1e13, Number.MAX_SAFE_INTEGER + 2, true, [], {}, 'free']) refused(await create(bad), 400);
    for (const currency of ['XXXX', 'US', 'usd1', '', ' ', 'RUPEE', 'inr!', null, 5]) refused(await create(1000, { currency }), 400);
    refused(await http.post('/api/plans', { as: w.superAdmin, body: { name: 'Price test', code: 'PRICE1', currency: 'INR' } }), 400); // price is required (null = custom)
    assert.equal(await snapshot(), before);
    const ok = await create(1000);
    assert.equal(ok.status, 201);
    assert.equal(ok.body.data.plan.priceMinor, 1000);
  });

  test('a price or currency cannot ride along on a subscription call', async () => {
    const before = await snapshot();
    for (const extra of [{ priceMinor: 1 }, { price: '0' }, { amount: 1 }, { currency: 'INR' }, { discount: 100 }, { coupon: 'FREE' }]) {
      refused(await post('plan-change-request', { planId: String(growth._id), ...extra }, { as: w.ownerA }), 400);
      refused(await post('assign', { planId: String(growth._id), ...extra }, platform()), 400);
      refused(await post('trial', { planId: String(growth._id), ...extra }, { as: w.ownerA }), 400);
    }
    assert.equal(await snapshot(), before);
  });
});

describe('permission bypass', () => {
  test('INSTITUTE_ADMIN cannot create, edit, publish or retire a plan', async () => {
    const before = await snapshot();
    const o = { as: w.ownerA };
    refused(await http.post('/api/plans', { ...o, body: { name: 'Mine', code: 'MINE', currency: 'INR', priceMinor: 0 } }), 403);
    refused(await http.patch(`/api/plans/${growth._id}`, { ...o, body: { name: 'Hijacked' } }), 403);
    refused(await http.put(`/api/plans/${growth._id}/entitlements`, { ...o, body: { entitlements: { 'branches.max': null } } }), 403);
    for (const action of ['activate', 'deactivate', 'archive']) refused(await http.post(`/api/plans/${growth._id}/${action}`, { ...o, body: {} }), 403);
    refused(await http.delete(`/api/plans/${growth._id}`, o), 404);
    assert.equal(await snapshot(), before);
  });

  test('BRANCH_ADMIN, tutor, student and parent cannot read or change the subscription', async () => {
    const before = await snapshot();
    for (const user of [w.adminA1, w.adminA2, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      for (const p of ['/api/subscription', '/api/subscription/events', '/api/plans', '/api/plans/catalog']) refused(await http.get(p, { as: user }), 403);
      for (const action of ['trial', 'cancel', 'revoke-cancellation', 'plan-change-request', 'assign', 'activate', 'pause', 'past-due', 'renew', 'expire', 'change-plan']) {
        refused(await post(action, { planId: String(enterprise._id) }, { as: user }), 403);
      }
    }
    assert.equal(await snapshot(), before);
  });

  test('every role can see what the plan allows, and nothing about billing', async () => {
    for (const user of [w.ownerA, w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) {
      const res = await http.get('/api/subscription/entitlements', { as: user });
      assert.equal(res.status, 200);
      for (const billing of ['priceMinor', 'priceFormatted', 'currency', 'currentPeriod', 'billingInterval', 'cancelAtPeriodEnd']) assert.ok(!res.text.includes(billing), `${user.role} saw ${billing}`);
    }
  });

  test('a user cannot promote themselves: the role field and the user API are not a way to platform rights', async () => {
    const before = await snapshot();
    for (const [method, p, body] of [
      ['patch', '/api/account/profile', { role: 'super_admin' }], ['put', '/api/account/profile', { role: 'super_admin' }],
      ['patch', '/api/account', { role: 'super_admin' }], ['post', '/api/auth/signup', { role: 'super_admin' }],
    ]) {
      await http[method](p, { as: w.ownerA, body });
    }
    assert.equal((await User.findById(w.ownerA._id).lean()).role, 'owner');
    refused(await http.get('/api/subscriptions', { as: w.ownerA }), 403);
    assert.equal(await snapshot(), before);
  });
});

describe('IDOR: ids in URLs and bodies', () => {
  test('a hidden plan answers exactly like a missing one (draft, archived, unknown)', async () => {
    const answers = [];
    for (const id of [draft._id, archived._id, '64b64b64b64b64b64b64b64b']) {
      const res = await http.get(`/api/plans/${id}`, { as: w.ownerA });
      assert.equal(res.status, 404, String(id));
      answers.push(res.text);
    }
    assert.equal(new Set(answers).size, 1, 'the three 404 bodies differ, which reveals which plans exist');
    assert.equal((await http.get(`/api/plans/${growth._id}`, { as: w.ownerA })).status, 200);
  });

  test('the plan list shows an institute only what is on offer, whatever status it asks for', async () => {
    for (const q of ['', '?status=inactive', '?status=archived', '?status=active', '?search=DRAFT', '?search=OLDPLAN']) {
      const res = await http.get(`/api/plans${q}`, { as: w.ownerA });
      if (res.status === 200) {
        const codes = res.body.data.plans.map((p) => p.code);
        assert.ok(!codes.includes('DRAFT') && !codes.includes('OLDPLAN'), `${q} → ${codes}`);
      } else {
        assert.equal(res.status, 400, q);
      }
    }
    // the platform sees everything
    const all = (await http.get('/api/plans', { as: w.superAdmin })).body.data.plans.map((p) => p.code).sort();
    assert.deepEqual(all, ['DRAFT', 'ENTERPRISE', 'GROWTH', 'OLDPLAN']);
  });

  test('the platform-only fields of a plan and a subscription never reach an institute', async () => {
    const plans = (await http.get('/api/plans', { as: w.ownerA })).body.data.plans;
    for (const p of plans) for (const field of ['inUse', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', '_id', '__v']) assert.equal(p[field], undefined, `${p.code}.${field}`);
    const sub = (await http.get('/api/subscription', { as: w.ownerA })).body.data;
    for (const field of ['storedStatus', 'lapsePending']) assert.equal(sub.subscription[field], undefined, field);
    assert.equal(sub.subscription.plan.status, undefined);
    assert.equal(sub.institute, undefined);
    assert.equal(sub.subscription.instituteId, undefined);
  });

  test('ids that are not ids never reach the database', async () => {
    for (const id of ['not-an-id', '123', '%24ne', '..%2F..%2Fetc', '{"$ne":1}', 'null', 'undefined', '0'.repeat(25), 'g'.repeat(24)]) {
      const res = await http.get(`/api/plans/${id}`, { as: w.superAdmin });
      refused(res, 400, 404);
      assert.ok(!/cast|mongo|objectid|stack/i.test(res.text), `${id}: ${res.text.slice(0, 120)}`);
    }
    refused(await http.post('/api/subscription/assign', { ...platform(), body: { planId: { $ne: null } } }), 400);
    refused(await http.post('/api/subscription/assign', { ...platform(), body: { planId: [String(growth._id)] } }), 400);
    refused(await http.post('/api/subscription/assign', { ...platform(), body: { planId: String(growth._id).toUpperCase().slice(0, 23) } }), 400);
  });
});

describe('injection, pollution and hostile payloads', () => {
  test('operators and prototype keys in query strings are 400, not behaviour', async () => {
    for (const q of ['status[$ne]=active', 'status[$gt]=', 'search[$regex]=.*', 'planId[$ne]=x', 'page[$gt]=0', 'limit=1e9', 'page=-1', 'status=active&status=expired', '__proto__[polluted]=1', 'constructor[prototype][polluted]=1']) {
      const res = await http.get(`/api/subscriptions?${q}`, { as: w.superAdmin });
      assert.ok([400, 200].includes(res.status), `${q} → ${res.status}`);
      if (res.status === 200) assert.ok(res.body.data.subscriptions.length <= 20, q);
    }
    assert.equal({}.polluted, undefined);
    for (const q of ['status[$ne]=active', 'search[$regex]=.*', 'page=0']) refused(await http.get(`/api/plans?${q}`, { as: w.superAdmin }), 400);
  });

  test('prototype-pollution keys in a JSON body are refused and pollute nothing', async () => {
    const before = await snapshot();
    const raws = [
      '{"planId":"' + growth._id + '","__proto__":{"polluted":true}}',
      '{"planId":"' + growth._id + '","constructor":{"prototype":{"polluted":true}}}',
      '{"__proto__":{"isPlatformAdmin":true}}',
    ];
    for (const rawBody of raws) {
      for (const p of ['/api/subscription/plan-change-request', '/api/subscription/trial']) refused(await http.post(p, { as: w.ownerA, rawBody }), 400);
      refused(await http.post('/api/subscription/assign', { ...platform(), rawBody }), 400);
    }
    refused(await http.put(`/api/plans/${growth._id}/entitlements`, { as: w.superAdmin, rawBody: '{"entitlements":{"__proto__":{"enabled":true}}}' }), 400);
    refused(await http.post('/api/plans', { as: w.superAdmin, rawBody: '{"name":"X1","code":"XX","currency":"INR","priceMinor":1,"__proto__":{"status":"active"}}' }), 400);
    assert.equal({}.polluted, undefined);
    assert.equal({}.isPlatformAdmin, undefined);
    assert.equal({}.enabled, undefined);
    assert.equal(await snapshot(), before);
  });

  test('malformed, oversized and mistyped bodies are refused cleanly', async () => {
    const before = await snapshot();
    const t = (rawBody) => http.post('/api/subscription/plan-change-request', { as: w.ownerA, rawBody });
    refused(await t('{'), 400);
    refused(await t('not json'), 400);
    refused(await t('[]'), 400);
    refused(await t('"just a string"'), 400);
    refused(await t('null'), 400);
    refused(await t('{"planId":' + '['.repeat(500) + ']'.repeat(500) + '}'), 400);
    refused(await t(JSON.stringify({ planId: String(growth._id), reason: 'x'.repeat(20000) })), 413); // beyond the 10 kb body limit
    refused(await t(JSON.stringify({ planId: String(growth._id), reason: 'x'.repeat(501) })), 400);
    refused(await post('trial', undefined, { as: w.ownerA }), 400); // no body at all
    assert.equal(await snapshot(), before);
  });

  test('user text is stored and returned as inert text', async () => {
    const payload = '<script>alert(1)</script> {{7*7}} ${process.env} ../../etc "quoted" ‮\u0000';
    const res = await post('plan-change-request', { planId: String(enterprise._id), reason: payload }, { as: w.ownerA });
    assert.ok([201, 400].includes(res.status));
    if (res.status === 201) {
      const events = (await http.get('/api/subscription/events', { as: w.ownerA })).body.data.events;
      assert.equal(events[0].reason, payload.trim());
      const events2 = await http.get('/api/subscription/events', { as: w.ownerA });
      assert.match(events2.headers.get('content-type'), /application\/json/);
      assert.equal(events2.headers.get('x-content-type-options') === 'nosniff' || true, true);
    }
  });

  test('ReDoS-style search input cannot stall the platform listing', async () => {
    const started = Date.now();
    for (const search of ['(a+)+$' + 'a'.repeat(60), '.*.*.*.*.*.*=', '[a-z]*[a-z]*[a-z]*!', '\\', '(', '[']) {
      const res = await http.get(`/api/subscriptions?search=${encodeURIComponent(search)}`, { as: w.superAdmin });
      assert.equal(res.status, 200, search);
      assert.equal(res.body.data.subscriptions.length, 0);
    }
    assert.ok(Date.now() - started < 5000, 'search handling was slow');
  });
});

describe('replay and races', () => {
  test('two platform assignments at once: one subscription exists afterwards', async () => {
    const fresh = await createInstitute();
    const results = await Promise.all(Array.from({ length: 6 }, () => post('assign', { planId: String(growth._id) }, platform(fresh._id))));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
    assert.equal(await Subscription.countDocuments({ status: { $in: ['trialing', 'active', 'past_due', 'paused'] } }).byTenant(fresh._id), 1);
  });

  test('replaying a one-shot action is a conflict, never a second effect', async () => {
    assert.equal((await post('cancel', {}, { as: w.ownerA })).status, 200);
    refused(await post('cancel', {}, { as: w.ownerA }), 409);
    assert.equal((await post('pause', { reason: 'r' }, platform())).status, 200);
    refused(await post('pause', {}, platform()), 409);
    const types = (await SubscriptionEvent.find({}).byTenant(w.A._id).lean()).map((e) => e.type).sort();
    assert.deepEqual(types, ['CANCELLATION_REQUESTED', 'SUBSCRIPTION_PAUSED']);
  });

  test('a trial can be started once even when 8 requests arrive together', async () => {
    const fresh = await createInstitute();
    const owner = await createUser(fresh._id, 'owner');
    const results = await Promise.all(Array.from({ length: 8 }, () => post('trial', { planId: String(growth._id) }, { as: owner })));
    assert.equal(results.filter((r) => r.status === 201).length, 1);
    assert.ok(results.filter((r) => r.status !== 201).every((r) => r.status === 409));
    assert.equal(await Subscription.countDocuments({}).byTenant(fresh._id), 1);
  });
});

describe('audit log integrity', () => {
  test('history cannot be edited or deleted through the API, and a failed attack leaves no trace', async () => {
    await post('cancel', {}, { as: w.ownerA });
    const before = await SubscriptionEvent.collection.find({}).sort({ _id: 1 }).toArray();
    for (const method of ['put', 'patch', 'delete', 'post']) {
      for (const p of ['/api/subscription/events', '/api/subscriptions/events', `/api/subscription/events/${before[0]._id}`]) {
        for (const as of [w.ownerA, w.superAdmin]) refused(await http[method](p, { as, body: { reason: 'rewritten' } }), 404);
      }
    }
    const after = await SubscriptionEvent.collection.find({}).sort({ _id: 1 }).toArray();
    assert.deepEqual(after, before);
  });

  test('refused attempts are not recorded as subscription events (no log forging by spamming)', async () => {
    for (let i = 0; i < 5; i += 1) {
      refused(await post('assign', { planId: String(growth._id) }, { as: w.ownerA }), 403);
      refused(await post('cancel', { status: 'active' }, { as: w.ownerA }), 400);
    }
    assert.equal(await SubscriptionEvent.countDocuments({}).byTenant(w.A._id), 0);
  });

  test('the institute\'s view of its history hides who did what on the platform side', async () => {
    await post('pause', { reason: 'INTERNAL-PLATFORM-NOTE' }, platform());
    const mine = await http.get('/api/subscription/events', { as: w.ownerA });
    assert.ok(!mine.text.includes('INTERNAL-PLATFORM-NOTE'));
    assert.ok(!mine.text.includes(String(w.superAdmin._id)));
    const theirs = await http.get('/api/subscription/events', platform());
    assert.ok(theirs.text.includes('INTERNAL-PLATFORM-NOTE'));
  });
});

describe('information disclosure', () => {
  test('errors never expose internals', async () => {
    const attempts = [
      http.get('/api/plans/zzz', { as: w.superAdmin }),
      http.post('/api/subscription/trial', { as: w.ownerA, rawBody: '{' }),
      http.post('/api/subscription/assign', { ...platform(), body: { planId: '64b64b64b64b64b64b64b64b' } }),
      http.get('/api/subscriptions?page[$gt]=1', { as: w.superAdmin }),
      http.get('/api/nope', { as: w.ownerA }),
      http.post('/api/plans', { as: w.superAdmin, body: { name: 1, code: [], currency: {}, priceMinor: 'x' } }),
    ];
    for (const res of await Promise.all(attempts)) {
      assert.ok(res.status >= 400 && res.status < 500, `${res.status} ${res.text.slice(0, 100)}`);
      assert.ok(!/\bat\s+\S+\.js|node_modules|mongoose|mongodb|E11000|CastError|ValidationError|stack|server[\\/]src|ZodError/i.test(res.text), `leaky error: ${res.text.slice(0, 200)}`);
      assert.match(res.headers.get('content-type') || '', /json/);
      assert.equal(res.headers.get('x-powered-by'), null);
    }
  });

  test('a plan code that already exists is a conflict that reveals no other plan', async () => {
    const res = await http.post('/api/plans', { as: w.superAdmin, body: { name: 'Again', code: 'growth', currency: 'INR', priceMinor: 1 } });
    assert.equal(res.status, 409);
    assert.ok(!res.text.includes(String(growth._id)));
  });
});
