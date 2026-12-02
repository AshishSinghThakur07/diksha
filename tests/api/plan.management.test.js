// Module 07 / Sprint 03 — plan management API: platform-only writes, institute-safe reads, immutability, validation.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, createPlan } = require('../helpers/factories');

const { mongoose } = db;

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const body = (extra = {}) => ({ name: 'Starter', code: 'starter', currency: 'inr', priceMinor: 99900, ...extra });
const create = (as, extra, o = {}) => http.post('/api/plans', { as, body: body(extra), ...o });
const codes = (res) => res.body.data.plans.map((p) => p.code);

describe('authentication and role gates', () => {
  test('every endpoint rejects anonymous callers (401)', async () => {
    const id = (await createPlan()).id;
    const calls = [
      http.get('/api/plans'), http.get('/api/plans/catalog'), http.get(`/api/plans/${id}`),
      http.post('/api/plans', { body: body() }), http.patch(`/api/plans/${id}`, { body: { name: 'x1' } }),
      http.put(`/api/plans/${id}/entitlements`, { body: { entitlements: {} } }),
      http.post(`/api/plans/${id}/activate`), http.post(`/api/plans/${id}/deactivate`), http.post(`/api/plans/${id}/archive`),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
  });

  test('branch admin, tutor, student and parent cannot even read the plan catalogue (403)', async () => {
    for (const user of [w.adminA1, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      assert.equal((await http.get('/api/plans', { as: user })).status, 403, user.role);
      assert.equal((await http.get('/api/plans/catalog', { as: user })).status, 403, user.role);
    }
  });

  test('institute admin: read-only. Every write is 403 — including on plans that do not exist', async () => {
    const plan = await createPlan();
    const ghost = '64b64b64b64b64b64b64b64b';
    const attempts = [
      http.post('/api/plans', { as: w.ownerA, body: body() }),
      http.patch(`/api/plans/${plan._id}`, { as: w.ownerA, body: { priceMinor: 0 } }),
      http.patch(`/api/plans/${ghost}`, { as: w.ownerA, body: { name: 'xx' } }),
      http.put(`/api/plans/${plan._id}/entitlements`, { as: w.ownerA, body: { entitlements: { 'branches.max': null } } }),
      http.post(`/api/plans/${plan._id}/archive`, { as: w.ownerA }),
      http.post(`/api/plans/${plan._id}/deactivate`, { as: w.ownerA }),
      http.post(`/api/plans/${plan._id}/activate`, { as: w.ownerA }),
    ];
    for (const res of await Promise.all(attempts)) assert.equal(res.status, 403);
    const stored = await Plan.findById(plan._id);
    assert.equal(stored.priceMinor, 99900);
    assert.equal(stored.status, 'active');
  });
});

describe('visibility', () => {
  test('institute admins see only plans on offer; platform admins see everything', async () => {
    await createPlan({ code: 'LIVE', sortOrder: 1 });
    await createPlan({ code: 'DRAFT', status: 'inactive', sortOrder: 2 });
    await createPlan({ code: 'OLD', status: 'archived', sortOrder: 3 });

    assert.deepEqual(codes(await http.get('/api/plans', { as: w.ownerA })), ['LIVE']);
    assert.deepEqual(codes(await http.get('/api/plans', { as: w.superAdmin })), ['LIVE', 'DRAFT', 'OLD']);
    // a status filter cannot widen an institute's view
    assert.deepEqual(codes(await http.get('/api/plans?status=archived', { as: w.ownerA })), ['LIVE']);
    assert.deepEqual(codes(await http.get('/api/plans?status=archived', { as: w.superAdmin })), ['OLD']);
  });

  test('a plan that is not on offer does not exist for an institute (404), but does for the platform', async () => {
    const draft = await createPlan({ code: 'DRAFT', status: 'inactive' });
    const live = await createPlan({ code: 'LIVE' });
    assert.equal((await http.get(`/api/plans/${draft._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/plans/${live._id}`, { as: w.ownerA })).status, 200);
    assert.equal((await http.get(`/api/plans/${draft._id}`, { as: w.superAdmin })).status, 200);
    assert.equal((await http.get('/api/plans/64b64b64b64b64b64b64b64b', { as: w.ownerA })).status, 404);
    assert.equal((await http.get('/api/plans/not-an-id', { as: w.ownerA })).status, 400);
  });

  test('institutes get no platform-only fields; platform admins do', async () => {
    const plan = await createPlan({ code: 'LIVE' });
    const asOwner = (await http.get(`/api/plans/${plan._id}`, { as: w.ownerA })).body.data.plan;
    const asSuper = (await http.get(`/api/plans/${plan._id}`, { as: w.superAdmin })).body.data.plan;
    for (const hidden of ['inUse', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy', '__v', '_id']) assert.ok(!(hidden in asOwner), hidden);
    assert.equal(asSuper.inUse, false);
    assert.ok(asSuper.createdAt);
  });

  test('entitlements come back as a full, labelled list for every plan', async () => {
    await createPlan({ code: 'LIVE' }, { 'branches.max': 5, 'students.max': null, 'ai_assistant.enabled': true });
    const plan = (await http.get('/api/plans', { as: w.ownerA })).body.data.plans[0];
    const byKey = Object.fromEntries(plan.entitlements.map((e) => [e.key, e]));
    assert.equal(byKey['branches.max'].limit, 5);
    assert.equal(byKey['students.max'].unlimited, true);
    assert.equal(byKey['ai_assistant.enabled'].enabled, true);
    assert.equal(byKey['tutors.max'].limit, 0); // not defined → denied, not omitted
    assert.equal(byKey['online_classes.enabled'].enabled, false);
    assert.equal(byKey['branches.max'].label, 'Branches');
  });

  test('catalog endpoint lists every entitlement key with metadata', async () => {
    const res = await http.get('/api/plans/catalog', { as: w.ownerA });
    assert.equal(res.status, 200);
    const keys = res.body.data.entitlements.map((e) => e.key);
    assert.ok(keys.includes('branches.max') && keys.includes('ai_assistant.enabled'));
    assert.ok(res.body.data.entitlements.every((e) => e.label && e.type));
  });

  test('filters, search and pagination (platform)', async () => {
    for (let i = 1; i <= 5; i += 1) await createPlan({ code: `P${i}`, name: `Plan ${i}`, sortOrder: i, status: i % 2 ? 'active' : 'inactive' });
    assert.deepEqual(codes(await http.get('/api/plans?status=inactive', { as: w.superAdmin })), ['P2', 'P4']);
    assert.deepEqual(codes(await http.get('/api/plans?search=p3', { as: w.superAdmin })), ['P3']);
    assert.deepEqual(codes(await http.get('/api/plans?search=.*', { as: w.superAdmin })), []); // literal, not a regex
    const page = await http.get('/api/plans?limit=2&page=2', { as: w.superAdmin });
    assert.deepEqual(codes(page), ['P3', 'P4']);
    assert.deepEqual(page.body.data.pagination, { total: 5, page: 2, limit: 2, pages: 3 });
    for (const q of ['status=deleted', 'page=0', 'limit=1000', 'search[$ne]=x', 'status[$ne]=active']) {
      assert.equal((await http.get(`/api/plans?${q}`, { as: w.superAdmin })).status, 400, q);
    }
  });
});

describe('creating plans', () => {
  test('a platform admin creates a plan: inactive draft, code upper-cased, no entitlements yet', async () => {
    const res = await create(w.superAdmin);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const p = res.body.data.plan;
    assert.equal(p.code, 'STARTER');
    assert.equal(p.currency, 'INR');
    assert.equal(p.status, 'inactive');
    assert.equal(p.priceMinor, 99900);
    assert.equal(p.priceFormatted, '₹999.00');
    assert.equal(p.billingInterval, 'monthly');
    assert.equal(p.trialDays, 0);
    for (const entitlement of p.entitlements) {
      if (entitlement.type === 'boolean') assert.equal(entitlement.enabled, false);
      else assert.equal(entitlement.limit, ['batches.max', 'storage.max'].includes(entitlement.key) ? null : 0);
    }
  });

  test('custom pricing: price may be null, free: 0', async () => {
    assert.equal((await create(w.superAdmin, { code: 'CUSTOM', priceMinor: null })).body.data.plan.priceFormatted, null);
    assert.equal((await create(w.superAdmin, { code: 'FREE', priceMinor: 0 })).body.data.plan.priceFormatted, '₹0.00');
  });

  test('duplicate code → 409 on the code field', async () => {
    await create(w.superAdmin);
    const dup = await create(w.superAdmin, { name: 'Another', code: 'Starter' });
    assert.equal(dup.status, 409);
    assert.ok(dup.body.errors.code);
    assert.ok(!/idx_|E11000|[a-f0-9]{24}/.test(JSON.stringify(dup.body)));
  });

  test('validation: every rule reports a per-field message', async () => {
    const cases = [
      [{ name: '' }, 'name'], [{ name: 'A' }, 'name'], [{ name: 'x'.repeat(101) }, 'name'],
      [{ code: '' }, 'code'], [{ code: '1ABC' }, 'code'], [{ code: 'has space' }, 'code'], [{ code: 'x'.repeat(33) }, 'code'],
      [{ currency: 'RUPEE' }, 'currency'], [{ currency: 'ZZZ' }, 'currency'], [{ currency: '' }, 'currency'],
      [{ priceMinor: 999.5 }, 'priceMinor'], [{ priceMinor: -1 }, 'priceMinor'], [{ priceMinor: '99900' }, 'priceMinor'],
      [{ priceMinor: 1e13 }, 'priceMinor'], [{ priceMinor: undefined }, 'priceMinor'],
      [{ trialDays: -1 }, 'trialDays'], [{ trialDays: 366 }, 'trialDays'], [{ trialDays: 1.5 }, 'trialDays'],
      [{ billingInterval: 'weekly' }, 'billingInterval'], [{ sortOrder: -1 }, 'sortOrder'], [{ description: 'x'.repeat(501) }, 'description'],
    ];
    for (const [extra, field] of cases) {
      const res = await create(w.superAdmin, { code: 'VALID', ...extra });
      assert.equal(res.status, 400, JSON.stringify(extra));
      assert.ok(res.body.errors[field], `${field}: ${JSON.stringify(res.body)}`);
    }
    assert.equal(await Plan.countDocuments({}), 0);
  });

  test('mass assignment: status, ids, audit fields and inline entitlements are rejected', async () => {
    for (const [field, value] of Object.entries({
      status: 'active', _id: '64b64b64b64b64b64b64b64b', createdBy: String(w.ownerA._id), updatedBy: String(w.ownerA._id),
      entitlements: { 'branches.max': 99 }, subscriptions: 5, isPublic: true,
    })) {
      const res = await create(w.superAdmin, { code: 'MASS', [field]: value });
      assert.equal(res.status, 400, field);
      assert.equal(res.body.errors[field], 'This field is not allowed.', field);
    }
    assert.equal(await Plan.countDocuments({}), 0);
  });

  test('a decimal money string, NaN-ish values and objects never become a price', async () => {
    for (const price of ['999.00', {}, [], true, 'abc']) {
      assert.equal((await create(w.superAdmin, { code: 'MONEY', priceMinor: price })).status, 400, JSON.stringify(price));
    }
  });
});

describe('editing plans', () => {
  test('editable fields change; code and status cannot be changed this way', async () => {
    const plan = await createPlan({ code: 'LIVE' }, { 'branches.max': 5 });
    const ok = await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { name: 'Renamed', description: 'New text', trialDays: 7, sortOrder: 5 } });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.equal(ok.body.data.plan.name, 'Renamed');
    assert.equal(ok.body.data.plan.trialDays, 7);

    for (const [field, value] of Object.entries({ code: 'HACKED', status: 'archived', createdBy: String(w.ownerA._id), _id: '64b64b64b64b64b64b64b64b' })) {
      assert.equal((await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { [field]: value } })).status, 400, field);
    }
    const stored = await Plan.findById(plan._id);
    assert.equal(stored.code, 'LIVE');
    assert.equal(stored.status, 'active');
    assert.equal((await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: {} })).status, 400);
  });

  test('price, currency and interval are frozen once any subscription references the plan', async () => {
    const plan = await createPlan({ code: 'LIVE' });
    // an unused plan can still be repriced
    assert.equal((await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { priceMinor: 120000 } })).status, 200);

    await mongoose.connection.collection('subscriptions').insertOne({ instituteId: w.A._id, planId: plan._id, startedAt: new Date(), status: 'cancelled' }); // history counts too
    const blocked = await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { priceMinor: 1, currency: 'USD', billingInterval: 'yearly' } });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.code, 'PLAN_IN_USE');
    assert.deepEqual(Object.keys(blocked.body.errors).sort(), ['billingInterval', 'currency', 'priceMinor']);
    assert.equal((await Plan.findById(plan._id)).priceMinor, 120000);

    // unchanged values and non-financial fields are still fine
    assert.equal((await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { priceMinor: 120000, name: 'Still editable' } })).status, 200);
    const detail = (await http.get(`/api/plans/${plan._id}`, { as: w.superAdmin })).body.data.plan;
    assert.equal(detail.inUse, true);
  });

  test('unknown plan 404; malformed id 400', async () => {
    assert.equal((await http.patch('/api/plans/64b64b64b64b64b64b64b64b', { as: w.superAdmin, body: { name: 'xx' } })).status, 404);
    assert.equal((await http.patch('/api/plans/nope', { as: w.superAdmin, body: { name: 'xx' } })).status, 400);
  });
});

describe('entitlements', () => {
  const put = (plan, entitlements, as = w.superAdmin) => http.put(`/api/plans/${plan._id}/entitlements`, { as, body: { entitlements } });

  test('a platform admin replaces the set; omitted keys become denied', async () => {
    const plan = await createPlan({ code: 'LIVE' }, { 'students.max': 100, 'ai_assistant.enabled': true });
    const res = await put(plan, { 'branches.max': 3, 'students.max': null, 'online_classes.enabled': true });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const byKey = Object.fromEntries(res.body.data.plan.entitlements.map((e) => [e.key, e]));
    assert.equal(byKey['branches.max'].limit, 3);
    assert.equal(byKey['students.max'].unlimited, true);
    assert.equal(byKey['online_classes.enabled'].enabled, true);
    assert.equal(byKey['ai_assistant.enabled'].enabled, false); // removed
  });

  test('invalid entitlements are rejected per key and change nothing', async () => {
    const plan = await createPlan({ code: 'LIVE' }, { 'branches.max': 5 });
    const res = await put(plan, { 'branches.max': 9, 'nope.max': 1, 'students.max': '10', 'ai_assistant.enabled': 1, 'tutors.max': -2 });
    assert.equal(res.status, 400);
    for (const key of ['nope.max', 'students.max', 'ai_assistant.enabled', 'tutors.max']) assert.ok(res.body.errors[key], key);
    assert.equal(await PlanEntitlement.countDocuments({ planId: plan._id }), 1);
    assert.equal((await PlanEntitlement.findOne({ planId: plan._id })).limit, 5);
  });

  test('body shape: only { entitlements: {…} }', async () => {
    const plan = await createPlan({ code: 'LIVE' }, {});
    for (const payload of [{}, { entitlements: [] }, { entitlements: 'x' }, { entitlements: {}, status: 'active' }, { 'branches.max': 5 }]) {
      assert.equal((await http.put(`/api/plans/${plan._id}/entitlements`, { as: w.superAdmin, body: payload })).status, 400, JSON.stringify(payload));
    }
  });

  test('archived plans are read-only', async () => {
    const plan = await createPlan({ code: 'OLD', status: 'archived' }, { 'branches.max': 5 });
    const res = await put(plan, { 'branches.max': 50 });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'PLAN_ARCHIVED');
    assert.equal((await http.patch(`/api/plans/${plan._id}`, { as: w.superAdmin, body: { name: 'New name' } })).body.code, 'PLAN_ARCHIVED');
  });
});

describe('plan lifecycle', () => {
  const act = (plan, action, as = w.superAdmin) => http.post(`/api/plans/${plan._id}/${action}`, { as });
  const statusOf = async (plan) => (await Plan.findById(plan._id)).status;

  test('draft → active → inactive → active → archived (terminal)', async () => {
    const plan = await createPlan({ status: 'inactive' }, { 'branches.max': 1 });
    assert.equal((await act(plan, 'activate')).body.data.plan.status, 'active');
    assert.equal((await act(plan, 'deactivate')).body.data.plan.status, 'inactive');
    assert.equal((await act(plan, 'activate')).status, 200);
    assert.equal((await act(plan, 'archive')).body.data.plan.status, 'archived');
    for (const action of ['activate', 'deactivate', 'archive']) {
      const res = await act(plan, action);
      assert.equal(res.status, 409, action);
      assert.equal(res.body.code, 'INVALID_TRANSITION');
    }
    assert.equal(await statusOf(plan), 'archived');
  });

  test('a plan with no entitlements cannot be activated', async () => {
    const plan = await createPlan({ status: 'inactive' }, {});
    const res = await act(plan, 'activate');
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'PLAN_INCOMPLETE');
    assert.equal(await statusOf(plan), 'inactive');
  });

  test('illegal moves are refused: activating an active plan, deactivating a draft', async () => {
    const live = await createPlan({}, { 'branches.max': 1 });
    const draft = await createPlan({ status: 'inactive' }, { 'branches.max': 1 });
    assert.equal((await act(live, 'activate')).status, 409);
    assert.equal((await act(draft, 'deactivate')).status, 409);
    assert.equal((await act(draft, 'archive')).status, 200); // a draft may be archived directly
  });

  test('deactivating hides the plan from institutes immediately', async () => {
    const plan = await createPlan({ code: 'LIVE' }, { 'branches.max': 1 });
    assert.deepEqual(codes(await http.get('/api/plans', { as: w.ownerA })), ['LIVE']);
    await act(plan, 'deactivate');
    assert.deepEqual(codes(await http.get('/api/plans', { as: w.ownerA })), []);
  });

  test('racing lifecycle requests cannot both win', async () => {
    const plan = await createPlan({}, { 'branches.max': 1 });
    const results = await Promise.all([act(plan, 'deactivate'), act(plan, 'deactivate'), act(plan, 'archive')]);
    assert.ok(results.some((r) => r.status === 200));
    assert.ok(['inactive', 'archived'].includes(await statusOf(plan)));
  });

  test('plans are never deleted: there is no DELETE route', async () => {
    const plan = await createPlan({ code: 'KEEP' });
    for (const [method, path] of [['delete', `/api/plans/${plan._id}`], ['delete', '/api/plans'], ['put', `/api/plans/${plan._id}`], ['post', `/api/plans/${plan._id}`]]) {
      assert.equal((await http[method](path, { as: w.superAdmin })).status, 404, `${method} ${path}`);
    }
    assert.equal(await Plan.countDocuments({}), 1);
  });

  test('lifecycle endpoints take no payload', async () => {
    const plan = await createPlan({ status: 'inactive' }, { 'branches.max': 1 });
    const res = await http.post(`/api/plans/${plan._id}/activate`, { as: w.superAdmin, body: { status: 'archived' } });
    assert.equal(res.status, 200); // body ignored, the action decides — and nothing about the payload was applied
    assert.equal(await statusOf(plan), 'active');
  });
});
