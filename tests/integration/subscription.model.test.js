// Module 07 / Sprint 04 — Subscription model: invariants, ONE effective subscription per institute (database-enforced),
// history, immutability and the tenant guard.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { Subscription, Plan, createInstitute, createPlan } = require('../helpers/factories');
const { TenantScopeError } = require('../helpers/server').src('utils/schema/tenantScope');

let A;
let B;
let plan;

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  A = await createInstitute();
  B = await createInstitute();
  plan = await createPlan();
});

const T0 = new Date('2026-01-01T00:00:00Z');
const T1 = new Date('2026-01-15T00:00:00Z');
const T2 = new Date('2026-02-01T00:00:00Z');

const trialing = (instituteId, extra = {}) => ({ instituteId, planId: plan._id, status: 'trialing', startedAt: T0, trialStart: T0, trialEnd: T1, ...extra });
const active = (instituteId, extra = {}) => ({ instituteId, planId: plan._id, status: 'active', startedAt: T0, currentPeriodStart: T0, currentPeriodEnd: T2, ...extra });
const ended = (instituteId, status, extra = {}) => ({ instituteId, planId: plan._id, status, startedAt: T0, endedAt: T1, ...extra });

const rejects = async (data, path) => {
  await assert.rejects(
    () => Subscription.create(data),
    (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors[path], `expected an error on "${path}", got: ${Object.keys(err.errors)}`);
      return true;
    }
  );
};
const duplicate = (err) => {
  assert.equal(err.code, 11000);
  return true;
};

describe('validation and invariants', () => {
  test('valid trialing and active subscriptions are accepted; defaults are safe', async () => {
    const t = await Subscription.create(trialing(A._id));
    assert.equal(t.cancelAtPeriodEnd, false);
    assert.equal(t.cancelledAt, null);
    assert.equal(t.endedAt, null);
    assert.equal((await Subscription.create(active(B._id))).status, 'active');
  });

  test('required fields', async () => {
    await rejects({ ...active(A._id), instituteId: undefined }, 'instituteId');
    await rejects({ ...active(A._id), planId: undefined }, 'planId');
    await rejects({ ...active(A._id), status: undefined }, 'status');
    await rejects({ ...active(A._id), startedAt: undefined }, 'startedAt');
  });

  test('status is a controlled vocabulary', async () => {
    for (const bad of ['ACTIVE', 'deleted', 'pending', '']) await rejects({ ...active(A._id), status: bad }, 'status');
  });

  test('a trial needs both ends and must end after it starts', async () => {
    await rejects(trialing(A._id, { trialEnd: null }), 'trialEnd');
    await rejects(trialing(A._id, { trialStart: null }), 'trialEnd');
    await rejects(trialing(A._id, { trialEnd: T0 }), 'trialEnd');
    await rejects(trialing(A._id, { trialEnd: new Date('2025-12-01T00:00:00Z') }), 'trialEnd');
  });

  test('a billing period must end after it starts; null end = open-ended', async () => {
    await rejects(active(A._id, { currentPeriodEnd: T0 }), 'currentPeriodEnd');
    assert.equal((await Subscription.create(active(A._id, { currentPeriodEnd: null }))).currentPeriodEnd, null);
  });

  test('ended subscriptions need an end date; paused ones a pause date; scheduled cancellations a request date', async () => {
    await rejects(ended(A._id, 'cancelled', { endedAt: null }), 'endedAt');
    await rejects(ended(A._id, 'expired', { endedAt: null }), 'endedAt');
    await rejects(active(A._id, { status: 'paused' }), 'pausedAt');
    await rejects(active(A._id, { cancelAtPeriodEnd: true }), 'cancelledAt');
    await Subscription.create(active(A._id, { cancelAtPeriodEnd: true, cancelledAt: T1 }));
  });
});

describe('at most ONE effective subscription per institute — enforced by the database', () => {
  for (const status of ['trialing', 'active', 'past_due', 'paused']) {
    test(`a second effective subscription is refused while one is ${status}`, async () => {
      const extra = status === 'paused' ? { pausedAt: T1 } : status === 'trialing' ? {} : {};
      const first = status === 'trialing' ? trialing(A._id) : active(A._id, { status, ...extra });
      await Subscription.create(first);
      await assert.rejects(() => Subscription.create(active(A._id)), duplicate);
      await assert.rejects(() => Subscription.create(trialing(A._id)), duplicate);
    });
  }

  test('history is unlimited: any number of cancelled / expired subscriptions next to one effective one', async () => {
    await Subscription.create(ended(A._id, 'cancelled'));
    await Subscription.create(ended(A._id, 'expired'));
    await Subscription.create(ended(A._id, 'expired'));
    await Subscription.create(active(A._id));
    assert.equal(await Subscription.countDocuments({}).byTenant(A._id), 4);
  });

  test('after the effective one ends a new one can start', async () => {
    const first = await Subscription.create(active(A._id));
    await assert.rejects(() => Subscription.create(active(A._id)), duplicate);
    await Subscription.updateOne({ _id: first._id }, { $set: { status: 'cancelled', endedAt: T1 } }).byTenant(A._id);
    await Subscription.create(active(A._id));
  });

  test('another institute is independent', async () => {
    await Subscription.create(active(A._id));
    await Subscription.create(active(B._id));
  });

  test('concurrent creation: exactly one wins', async () => {
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => Subscription.create(active(A._id))));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 11000));
    assert.equal(await Subscription.countDocuments({}).byTenant(A._id), 1);
  });
});

describe('ownership and the tenant guard', () => {
  test('instituteId cannot be reassigned', async () => {
    const sub = await Subscription.create(active(A._id));
    await Subscription.updateOne({ _id: sub._id }, { $set: { instituteId: B._id, cancelAtPeriodEnd: false } }).byTenant(A._id);
    assert.equal(String((await Subscription.findById(sub._id).byTenant(A._id)).instituteId), String(A._id));
    assert.equal(await Subscription.findById(sub._id).byTenant(B._id), null);
  });

  test('queries must declare their tenant', async () => {
    const throwsScope = (err) => {
      assert.ok(err instanceof TenantScopeError);
      return true;
    };
    for (const run of [
      () => Subscription.find({}), () => Subscription.findOne({ status: 'active' }), () => Subscription.countDocuments({}),
      () => Subscription.updateMany({}, { $set: { status: 'active' } }), () => Subscription.deleteMany({}),
      () => Subscription.aggregate([{ $match: {} }]),
    ]) {
      await assert.rejects(async () => run(), throwsScope);
    }
  });

  test('a tenant-scoped read never sees another institute’s subscription', async () => {
    await Subscription.create(active(A._id));
    await Subscription.create(active(B._id));
    assert.equal(await Subscription.countDocuments({ instituteId: B._id }).byTenant(A._id), 0);
    assert.equal((await Subscription.find({}).byTenant(A._id)).length, 1);
  });

  test('the indexes exist', async () => {
    const names = (await Subscription.collection.indexes()).map((i) => i.name);
    for (const expected of ['idx_subscription_one_effective', 'idx_subscription_institute_history', 'idx_subscription_status_trial_end', 'idx_subscription_status_period_end', 'idx_subscription_plan']) {
      assert.ok(names.includes(expected), expected);
    }
  });
});
