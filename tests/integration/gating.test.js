// Module 07 / Sprint 07 — feature gating: entitlement + limit decisions from a real subscription, driven by the server clock.
// Deny by default; permission ≠ entitlement; nothing is trusted from the caller.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Subscription, Plan, PlanEntitlement, createPlan, createBranch, createInstitute, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const gating = src('subscription/gating');
const clock = src('subscription/clock');
const { addDays } = src('subscription/time');
const { buildAccessContext } = src('authorization/accessContext');

let w;
const NOW = new Date('2026-05-01T09:00:00.000Z');
const access = (instituteId) => ({ instituteId: String(instituteId) }); // gating only needs the tenant
const code = (promise) => promise.then(() => null, (err) => err.errorCode);
const failure = (promise) => promise.then(() => null, (err) => err);

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
});
afterEach(() => clock.resetClock());

const planWith = (entitlements, overrides) => createPlan(overrides, entitlements);
const subscribe = (instituteId, plan, overrides) => provisionSubscription(instituteId, plan, overrides);
const trialing = { status: 'trialing', trialStart: addDays(NOW, -2), trialEnd: addDays(NOW, 12), currentPeriodStart: null, currentPeriodEnd: null };

describe('no subscription → everything is denied', () => {
  test('SUBSCRIPTION_REQUIRED for features and capacity', async () => {
    const a = access(w.A._id);
    assert.equal(await code(gating.assertEntitlement(a, 'ai_assistant.enabled')), 'SUBSCRIPTION_REQUIRED');
    assert.equal(await code(gating.assertCapacity(a, 'branches.max')), 'SUBSCRIPTION_REQUIRED');
    const ctx = await gating.contextFor(a);
    assert.equal(ctx.active, false);
    assert.equal(gating.hasEntitlement(ctx, 'ai_assistant.enabled'), false);
    assert.equal(gating.getLimit(ctx, 'branches.max'), 0);
  });
});

describe('an entitled subscription grants exactly what its plan says', () => {
  test('boolean features: only the enabled ones', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'online_classes.enabled': false }));
    const a = access(w.A._id);
    await gating.assertEntitlement(a, 'ai_assistant.enabled');
    const denied = await failure(gating.assertEntitlement(a, 'online_classes.enabled'));
    assert.equal(denied.statusCode, 403);
    assert.equal(denied.errorCode, 'FEATURE_UNAVAILABLE');
    assert.equal(denied.details.feature, 'online_classes.enabled');
    assert.equal(await code(gating.assertEntitlement(a, 'advanced_reports.enabled')), 'FEATURE_UNAVAILABLE'); // not mentioned → denied
  });

  test('numeric limits: room, no room, unlimited', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 5, 'students.max': null, 'tutors.max': 1 }));
    const a = access(w.A._id);

    const room = await gating.checkLimit(a, 'branches.max');
    assert.deepEqual({ allowed: room.allowed, limit: room.limit, used: room.used, remaining: room.remaining }, { allowed: true, limit: 5, used: 3, remaining: 2 });

    assert.equal((await gating.checkLimit(a, 'branches.max', { requested: 2 })).allowed, true);
    const over = await gating.checkLimit(a, 'branches.max', { requested: 3 });
    assert.deepEqual({ allowed: over.allowed, reason: over.reason }, { allowed: false, reason: 'PLAN_LIMIT_REACHED' });

    const unlimited = await gating.checkLimit(a, 'students.max', { requested: 1_000_000 });
    assert.deepEqual({ allowed: unlimited.allowed, unlimited: unlimited.unlimited, limit: unlimited.limit, remaining: unlimited.remaining }, { allowed: true, unlimited: true, limit: null, remaining: null });

    const full = await gating.checkLimit(a, 'tutors.max'); // 1 of 1
    assert.equal(full.allowed, false);
    assert.equal(full.remaining, 0);
  });

  test('a limit the plan does not mention is zero; a zero limit denies everything', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 5 }));
    const result = await gating.checkLimit(access(w.A._id), 'students.max');
    assert.deepEqual({ allowed: result.allowed, limit: result.limit }, { allowed: false, limit: 0 });
  });

  test('assertCapacity throws a safe, actionable 403', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 3 }));
    const err = await failure(gating.assertCapacity(access(w.A._id), 'branches.max'));
    assert.equal(err.statusCode, 403);
    assert.equal(err.errorCode, 'PLAN_LIMIT_REACHED');
    assert.deepEqual(err.details, { key: 'branches.max', limit: 3, used: 3, requested: 1 });
    assert.match(err.message, /branches limit/i);
    assert.ok(!/plan_|_id|mongo/i.test(JSON.stringify(err.details)));
  });

  test('assertCapacity returns the numbers when there is room', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 10 }));
    const result = await gating.assertCapacity(access(w.A._id), 'branches.max', 2);
    assert.equal(result.remaining, 7);
  });

  test('getRemainingCapacity: a number, null for unlimited, 0 when nothing is granted', async () => {
    const a = access(w.A._id);
    assert.equal(await gating.getRemainingCapacity(a, 'branches.max'), 0); // no subscription
    await subscribe(w.A._id, await planWith({ 'branches.max': 10, 'students.max': null }));
    assert.equal(await gating.getRemainingCapacity(access(w.A._id), 'branches.max'), 7);
    assert.equal(await gating.getRemainingCapacity(access(w.A._id), 'students.max'), null);
  });

  test('wrong key types are programmer errors, not silent denials', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 5 }));
    const a = access(w.A._id);
    await assert.rejects(() => gating.checkLimit(a, 'ai_assistant.enabled'), TypeError);
    await assert.rejects(() => gating.checkLimit(a, 'nope.max'), TypeError);
    await assert.rejects(() => gating.assertEntitlement(a, 'branches.max'), TypeError);
    await assert.rejects(() => gating.assertEntitlement(a, '__proto__'), TypeError);
  });
});

describe('the subscription state decides, using the SERVER clock', () => {
  test('a running trial is entitled', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true }), trialing);
    await gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled');
  });

  test('the same trial, after its end, is TRIAL_EXPIRED — with no write having happened', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'branches.max': 9 }), trialing);
    clock.setClock(() => addDays(NOW, 13));
    assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'TRIAL_EXPIRED');
    assert.equal(await code(gating.assertCapacity(access(w.A._id), 'branches.max')), 'TRIAL_EXPIRED');
    const [stored] = await Subscription.find({}).byTenant(w.A._id).lean();
    assert.equal(stored.status, 'trialing'); // reads never write
  });

  test('paused is denied with its own code', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true }), { status: 'paused', pausedAt: NOW });
    assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_PAUSED');
  });

  for (const status of ['cancelled', 'expired']) {
    test(`${status} is denied`, async () => {
      await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true }), { status, endedAt: addDays(NOW, -1) });
      assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_INACTIVE');
    });
  }

  test('past due keeps access during the grace window and loses it afterwards', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true }), { currentPeriodStart: addDays(NOW, -31), currentPeriodEnd: addDays(NOW, -1) });
    await gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled'); // 1 day past the period, grace is 7

    clock.setClock(() => addDays(NOW, 8)); // 9 days past the period end
    assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_INACTIVE');
  });

  test('an active subscription cancelled at period end keeps access until the period ends', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true }), { cancelAtPeriodEnd: true, cancelledAt: addDays(NOW, -3), currentPeriodEnd: addDays(NOW, 5) });
    await gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled');
    clock.setClock(() => addDays(NOW, 5));
    assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_INACTIVE');
  });

  test('a lapsed trial followed by a new subscription is judged by the NEWEST one', async () => {
    const plan = await planWith({ 'ai_assistant.enabled': true });
    await subscribe(w.A._id, plan, { ...trialing, status: 'expired', endedAt: addDays(NOW, -1), trialEnd: addDays(NOW, -1), trialStart: addDays(NOW, -15) });
    clock.setClock(() => addDays(NOW, 1));
    await subscribe(w.A._id, plan); // created later → the newest
    await gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled');
  });
});

describe('deny by default when the data is not trustworthy', () => {
  test('a subscription whose plan is gone grants nothing', async (t) => {
    const plan = await planWith({ 'ai_assistant.enabled': true });
    await subscribe(w.A._id, plan);
    await assert.rejects(Plan.deleteOne({ _id: plan._id }).exec(), { code: '23503' });
    const pool = Subscription.db.pool;
    const query = pool.query.bind(pool);
    t.mock.method(pool, 'query', async (sql, values) => {
      const result = await query(sql, values);
      if (sql.includes('AS plan_record')) result.rows[0].plan_record = null;
      return result;
    });
    const ctx = await gating.loadSubscriptionContext(w.A._id);
    assert.equal(ctx.active, false);
    assert.equal(await code(gating.assertEntitlement(access(w.A._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_REQUIRED');
    assert.equal(gating.hasEntitlement(ctx, 'ai_assistant.enabled'), false);
  });

  test('corrupt entitlement rows resolve to the denying default', async () => {
    const plan = await planWith({ 'ai_assistant.enabled': true, 'branches.max': 5 });
    await subscribe(w.A._id, plan);
    await PlanEntitlement.collection.updateMany({ planId: plan._id }, { $unset: { enabled: '', limit: '' } });
    const ctx = await gating.loadSubscriptionContext(w.A._id);
    assert.equal(gating.hasEntitlement(ctx, 'ai_assistant.enabled'), false);
    assert.equal(gating.getLimit(ctx, 'branches.max'), 0);
  });

  test('a meter that cannot answer denies instead of allowing', async (context) => {
    await subscribe(w.A._id, await planWith({ 'storage.max': 100 }));
    const StorageQuota = src('models/StorageQuota');
    context.mock.method(StorageQuota, 'findOne', () => ({ byTenant: () => ({
      lean: async () => ({ usedBytes: -1048576 }),
    }) }));
    const result = await gating.checkLimit(access(w.A._id), 'storage.max');
    assert.deepEqual({ allowed: result.allowed, reason: result.reason }, { allowed: false, reason: 'USAGE_UNKNOWN' });
    assert.equal(await code(gating.assertCapacity(access(w.A._id), 'storage.max')), 'USAGE_UNKNOWN');
  });

  test('…unless the caller states the usage it measured itself', async () => {
    await subscribe(w.A._id, await planWith({ 'storage.max': 100 }));
    const a = access(w.A._id);
    assert.equal((await gating.checkLimit(a, 'storage.max', { used: 40, requested: 60 })).allowed, true);
    assert.equal((await gating.checkLimit(a, 'storage.max', { used: 41, requested: 60 })).allowed, false);
  });

  test('an unlimited plan does not even need a meter', async () => {
    await subscribe(w.A._id, await planWith({ 'storage.max': null }));
    assert.equal((await gating.checkLimit(access(w.A._id), 'storage.max')).allowed, true);
  });
});

describe('tenant isolation', () => {
  test('one institute\'s plan never grants anything to another', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'branches.max': 50 }));
    assert.equal(await code(gating.assertEntitlement(access(w.B._id), 'ai_assistant.enabled')), 'SUBSCRIPTION_REQUIRED');
    assert.equal(await code(gating.assertCapacity(access(w.B._id), 'branches.max')), 'SUBSCRIPTION_REQUIRED');
  });

  test('each institute is measured against its own usage and its own limit', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 3 }));
    await subscribe(w.B._id, await planWith({ 'branches.max': 10 }));
    assert.equal(await code(gating.assertCapacity(access(w.A._id), 'branches.max')), 'PLAN_LIMIT_REACHED'); // 3 of 3
    await gating.assertCapacity(access(w.B._id), 'branches.max'); // 2 of 10
  });

  test('a brand-new institute starts with nothing', async () => {
    const fresh = await createInstitute();
    assert.equal(await code(gating.assertCapacity(access(fresh._id), 'branches.max')), 'SUBSCRIPTION_REQUIRED');
  });
});

describe('per-request memoization', () => {
  test('the context is resolved once per request, usage is counted fresh each time', async () => {
    await subscribe(w.A._id, await planWith({ 'branches.max': 5 }));
    const a = access(w.A._id); // one object = one request
    const first = await gating.contextFor(a);
    assert.equal(await gating.contextFor(a), first);
    assert.notEqual(await gating.contextFor(access(w.A._id)), first); // another request resolves again

    assert.equal((await gating.checkLimit(a, 'branches.max')).used, 3);
    await createBranch(w.A._id);
    assert.equal((await gating.checkLimit(a, 'branches.max')).used, 4);
  });
});

describe('permission AND entitlement', () => {
  const owner = () => buildAccessContext({ user: { _id: String(w.ownerA._id), role: 'owner' }, instituteId: String(w.A._id), memberships: [] });
  const tutor = () => buildAccessContext({ user: { _id: String(w.tutorA1._id), role: 'teacher' }, instituteId: String(w.A._id), memberships: [] });

  test('a feature is usable only when the role may AND the plan includes it', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'online_classes.enabled': false }));
    assert.equal(await gating.canUseFeature(owner(), 'branch.create', 'ai_assistant.enabled'), true);
    assert.equal(await gating.canUseFeature(owner(), 'branch.create', 'online_classes.enabled'), false); // role yes, plan no
    assert.equal(await gating.canUseFeature(tutor(), 'branch.create', 'ai_assistant.enabled'), false); // plan yes, role no
    assert.equal(await gating.canUseFeature(owner(), 'not.a.permission', 'ai_assistant.enabled'), false);
  });
});

describe('the helpers grant nothing when the subscription is not entitled — even if the plan lists it', () => {
  const owner = () => buildAccessContext({ user: { _id: String(w.ownerA._id), role: 'owner' }, instituteId: String(w.A._id), memberships: [] });
  const ended = { currentPeriodStart: addDays(NOW, -60), currentPeriodEnd: addDays(NOW, -30) };
  const STATES = [
    ['paused', { status: 'paused', pausedAt: NOW }],
    ['cancelled', { status: 'cancelled', endedAt: addDays(NOW, -1), ...ended }],
    ['expired', { status: 'expired', endedAt: addDays(NOW, -1), ...ended }],
    ['a trial that has ended', { ...trialing, trialStart: addDays(NOW, -20), trialEnd: addDays(NOW, -2) }],
  ];

  for (const [label, overrides] of STATES) {
    test(`${label}: features are off, limits are zero and canUseFeature is false`, async () => {
      await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'branches.max': 50 }), overrides);
      const ctx = await gating.loadSubscriptionContext(w.A._id);
      assert.equal(ctx.active, false);
      // the plan itself does list the entitlements…
      assert.equal(ctx.entitlements['ai_assistant.enabled'].enabled, true);
      assert.equal(ctx.entitlements['branches.max'].limit, 50);
      // …but nothing is granted while the subscription is not entitled
      assert.equal(gating.hasEntitlement(ctx, 'ai_assistant.enabled'), false);
      assert.equal(gating.getLimit(ctx, 'branches.max'), 0);
      assert.equal(await gating.canUseFeature(owner(), 'branch.create', 'ai_assistant.enabled'), false);
    });
  }

  test('the same plan grants them again once the subscription is entitled', async () => {
    await subscribe(w.A._id, await planWith({ 'ai_assistant.enabled': true, 'branches.max': 50 }));
    const ctx = await gating.loadSubscriptionContext(w.A._id);
    assert.equal(gating.hasEntitlement(ctx, 'ai_assistant.enabled'), true);
    assert.equal(gating.getLimit(ctx, 'branches.max'), 50);
    assert.equal(await gating.canUseFeature(owner(), 'branch.create', 'ai_assistant.enabled'), true);
  });
});
