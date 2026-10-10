// Module 07 / Sprint 07 — a plan change must not silently leave an institute above a limit it already exceeds.
// Refused with 409 USAGE_EXCEEDS_NEW_PLAN (listing every exceeded limit) unless a PLATFORM admin forces it; forcing never
// deletes data — it only keeps NEW creations blocked until usage drops.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Subscription, Plan, ROOMY_ENTITLEMENTS, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const clock = src('subscription/clock');
const SubscriptionEvent = src('models/SubscriptionEvent');

let http;
let w;
let current;
let small;
let fits;
const NOW = new Date('2026-05-01T09:00:00.000Z');

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan, SubscriptionEvent, Branch);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  current = await createPlan({ code: 'CURRENT' }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 10 });
  small = await createPlan({ code: 'SMALL' }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 1 });
  fits = await createPlan({ code: 'FITS' }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 3 });
  await provisionSubscription(w.A._id, current);
});
afterEach(() => clock.resetClock());

const platform = (body) => ({ as: w.superAdmin, headers: { 'X-Institute-Id': String(w.A._id) }, body });
const apply = (plan, extra = {}) => http.post('/api/subscription/change-plan', platform({ planId: String(plan._id), ...extra }));
const request = (plan, as = w.ownerA, extra = {}) => http.post('/api/subscription/plan-change-request', { as, body: { planId: String(plan._id), ...extra } });
const eventTypes = async () => (await SubscriptionEvent.find({}).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean()).map((e) => e.type);
const currentPlanId = async () => String((await Subscription.findOne({}).byTenant(w.A._id).lean()).planId);

describe('applying a plan change (platform)', () => {
  test('a plan the institute already outgrew is refused, naming every exceeded limit and the numbers', async () => {
    const res = await apply(small);
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'USAGE_EXCEEDS_NEW_PLAN');
    const conflict = res.body.details.conflicts.find((c) => c.key === 'branches.max');
    assert.deepEqual({ limit: conflict.limit, used: conflict.used, label: conflict.label }, { limit: 1, used: 3, label: 'Branches' });
    assert.equal(await currentPlanId(), String(current._id)); // nothing changed
    assert.deepEqual(await eventTypes(), []); // …and nothing recorded
  });

  test('a plan the current usage fits inside is applied', async () => {
    const res = await apply(fits);
    assert.equal(res.status, 200);
    assert.equal(await currentPlanId(), String(fits._id));
    assert.deepEqual(await eventTypes(), ['PLAN_CHANGED']);
  });

  test('force:true applies it anyway, keeps all data, and keeps NEW creations blocked', async () => {
    const res = await apply(small, { force: true, reason: 'Agreed with the institute' });
    assert.equal(res.status, 200);
    assert.equal(await currentPlanId(), String(small._id));
    assert.equal(await Branch.countDocuments({}).byTenant(w.A._id), 3); // nothing deleted

    const blocked = await http.post('/api/branches', { as: w.ownerA, body: { name: 'One more', code: 'MORE' } });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PLAN_LIMIT_REACHED');
    assert.deepEqual(blocked.body.details, { key: 'branches.max', limit: 1, used: 3, requested: 1 });

    // reducing usage is always possible; creation stays blocked until usage is BELOW the limit (1 of 1 is still full)
    assert.equal((await http.post(`/api/branches/${w.a3._id}/archive`, { as: w.ownerA, body: {} })).status, 200);
    assert.equal((await http.post(`/api/branches/${w.a2._id}/archive`, { as: w.ownerA, body: {} })).status, 200);
    const full = await http.post('/api/branches', { as: w.ownerA, body: { name: 'One more', code: 'MORE' } });
    assert.equal(full.body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(full.body.details.used, 1);
  });

  test('only a platform admin can force — an institute admin\'s attempt is refused before anything is evaluated', async () => {
    const res = await http.post('/api/subscription/change-plan', { as: w.ownerA, body: { planId: String(small._id), force: true } });
    assert.equal(res.status, 403);
    assert.equal(await currentPlanId(), String(current._id));
  });

  test('force must be a real boolean', async () => {
    for (const force of ['true', 1, 'yes', {}, []]) {
      const res = await apply(small, { force });
      assert.equal(res.status, 400, JSON.stringify(force));
    }
    assert.equal(await currentPlanId(), String(current._id));
  });

  test('the check reads the TARGET institute\'s usage, not the platform admin\'s own', async () => {
    // B is tiny (2 branches); A has 3. Targeting B with a 2-branch plan must pass, targeting A must not.
    const two = await createPlan({ code: 'TWO' }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 2 });
    await provisionSubscription(w.B._id, current);
    const forB = await http.post('/api/subscription/change-plan', { as: w.superAdmin, headers: { 'X-Institute-Id': String(w.B._id) }, body: { planId: String(two._id) } });
    assert.equal(forB.status, 200);
    assert.equal((await apply(two)).status, 409);
  });
});

describe('requesting a plan change (institute admin)', () => {
  test('a request for a plan the institute already outgrew is refused up front — it could never be applied', async () => {
    const res = await request(small);
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'USAGE_EXCEEDS_NEW_PLAN');
    assert.deepEqual(await eventTypes(), []);
  });

  test('a request for a plan that fits is recorded', async () => {
    const res = await request(fits);
    assert.equal(res.status, 201);
    assert.deepEqual(await eventTypes(), ['PLAN_CHANGE_REQUESTED']);
    assert.equal(await currentPlanId(), String(current._id)); // a request changes nothing
  });

  test('an institute admin cannot smuggle force into a request', async () => {
    const res = await request(small, w.ownerA, { force: true });
    assert.equal(res.status, 400);
    assert.deepEqual(await eventTypes(), []);
  });

  test('usage that drops makes the request possible', async () => {
    assert.equal((await request(small)).status, 409);
    await Branch.updateMany({ _id: { $in: [w.a2._id, w.a3._id] } }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    // students/tutors/admins limits of SMALL are roomy, branches is 1 and only a1 is left
    assert.equal((await request(small)).status, 201);
  });
});
