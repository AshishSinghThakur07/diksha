// Module 07 / Sprint 10 — database verification: indexes, unique rules, migration replay and the integrity audit.
//
const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, Institute, createPlan, provisionSubscription } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { recordEvent } = src('subscription/events');
const { EFFECTIVE_STATUSES } = src('subscription/constants');
const { verifySubscriptionData } = require(path.join(serverDir, 'scripts', 'verify-subscription-data'));

const MODELS = [Plan, PlanEntitlement, Subscription, SubscriptionEvent];

let http;
let w;
let plan;
let subA;
let subB;

before(async () => {
  await db.connect();
  await db.syncIndexes(...MODELS);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});

/** A small, consistent world: one plan, one effective subscription per institute, each with its history. */
const healthy = async () => {
  await db.clear();
  await db.syncIndexes(...MODELS); // clear() keeps indexes, but a corruption test may have dropped one
  w = await build();
  plan = await createPlan({ code: 'GROWTH', trialDays: 14 }, { 'branches.max': 5, 'students.max': null, 'ai_assistant.enabled': true });
  subA = await provisionSubscription(w.A._id, plan);
  subB = await provisionSubscription(w.B._id, plan);
  for (const [institute, sub] of [[w.A, subA], [w.B, subB]]) {
    await recordEvent({ instituteId: institute._id, subscriptionId: sub._id, type: 'SUBSCRIPTION_ACTIVATED', toStatus: 'active', toPlanId: plan._id });
  }
};
beforeEach(healthy);

const audit = async () => verifySubscriptionData();
const flagged = (report, name) => report.checks.find((c) => c.name === name);
const indexesOf = async (Model) => (await Model.collection.indexes()).map((ix) => ({ name: ix.name, key: ix.key, unique: !!ix.unique, partial: ix.predicate || null }));

describe('indexes', () => {
  test('every collection has its documented indexes', async () => {
    const plans = await indexesOf(Plan);
    assert.ok(plans.some((i) => JSON.stringify(i.key) === '{"code":1}' && i.unique), 'plans.code unique');

    const ents = await indexesOf(PlanEntitlement);
    assert.ok(ents.some((i) => JSON.stringify(i.key) === '{"planId":1,"key":1}' && i.unique), 'plan_entitlements (planId, key) unique');

    const subs = await indexesOf(Subscription);
    const oneEffective = subs.find((i) => i.name === 'idx_subscription_one_effective');
    assert.ok(oneEffective, 'the one-effective-subscription index');
    assert.equal(oneEffective.unique, true);
    assert.deepEqual([...oneEffective.partial.matchAll(/'([^']+)'/g)].map(match => match[1]).sort(), [...EFFECTIVE_STATUSES].sort());
    for (const name of ['idx_subscription_institute_history', 'idx_subscription_status_trial_end', 'idx_subscription_status_period_end', 'idx_subscription_plan']) {
      assert.ok(subs.some((i) => i.name === name), name);
    }

    const events = await indexesOf(SubscriptionEvent);
    assert.ok(events.some((i) => 'instituteId' in i.key), 'events are indexed by tenant');
  });

  test('syncing the indexes again changes nothing (migration replay)', async () => {
    const before = await Promise.all(MODELS.map(indexesOf));
    await db.syncIndexes(...MODELS);
    await db.syncIndexes(...MODELS);
    const after = await Promise.all(MODELS.map(indexesOf));
    assert.deepEqual(after, before);
  });
});

describe('unique rules (enforced by the database, not by code that might forget)', () => {
  const duplicate = (err) => {
    assert.equal(err.code, 11000);
    return true;
  };

  test('a plan code is unique, whatever its case', async () => {
    await assert.rejects(() => Plan.create({ name: 'Again', code: 'GROWTH', currency: 'INR', priceMinor: 1 }), duplicate);
    await assert.rejects(() => Plan.create({ name: 'Again', code: 'growth', currency: 'INR', priceMinor: 1 }), duplicate); // normalized to upper case
  });

  test('a plan has one row per entitlement key', async () => {
    await assert.rejects(() => PlanEntitlement.create({ planId: plan._id, key: 'branches.max', type: 'number', limit: 9 }), duplicate);
    await PlanEntitlement.create({ planId: (await createPlan({ code: 'OTHER' }, {}))._id, key: 'branches.max', type: 'number', limit: 9 }); // another plan may
  });

  test('an institute has one effective subscription; history is unlimited; other institutes are independent', async () => {
    const dup = (status, extra = {}) => Subscription.create({ instituteId: w.A._id, planId: plan._id, status, startedAt: new Date(), ...extra });
    for (const status of ['trialing', 'active', 'past_due', 'paused']) {
      const extra = status === 'trialing' ? { trialStart: new Date(), trialEnd: new Date(Date.now() + 1000) } : status === 'paused' ? { pausedAt: new Date() } : {};
      await assert.rejects(() => dup(status, extra), duplicate, status);
    }
    // ended ones are history and may be many
    await Subscription.updateOne({ _id: subA._id }, { status: 'expired', endedAt: new Date() }).byTenant(w.A._id);
    await dup('cancelled', { endedAt: new Date() });
    await dup('expired', { endedAt: new Date() });
    await dup('active'); // …and a new effective one is allowed once the old one ended
    await assert.rejects(() => dup('active'), duplicate);
    assert.equal(await Subscription.countDocuments({}).byTenant(w.B._id), 1); // B is unaffected throughout
  });

  test('two simultaneous creations leave exactly one effective subscription', async () => {
    await Subscription.updateOne({ _id: subA._id }, { status: 'cancelled', endedAt: new Date() }).byTenant(w.A._id);
    const make = () => Subscription.create({ instituteId: w.A._id, planId: plan._id, status: 'active', startedAt: new Date() });
    const results = await Promise.allSettled(Array.from({ length: 8 }, make));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 11000));
  });
});

describe('the integrity audit', () => {
  test('a healthy database passes every check', async () => {
    const report = await audit();
    assert.deepEqual(report.checks.filter((c) => c.count > 0), []);
    assert.equal(report.ok, true);
    assert.deepEqual(report.totals, { plans: 1, entitlements: 3, subscriptions: 2, events: 2, institutes: 3 });
  });

  test('data produced by the real API passes too (assign → pause → cancel → plan change request → expire)', async () => {
    const as = (id) => ({ as: w.superAdmin, headers: { 'X-Institute-Id': String(id) } });
    const fresh = await Institute.create({ name: 'Fresh', slug: 'fresh', status: 'active' });
    const other = await createPlan({ code: 'PRO' }, { 'branches.max': 9, 'students.max': 999, 'tutors.max': 99, 'admins.max': 99 });
    assert.equal((await http.post('/api/subscription/assign', { ...as(fresh._id), body: { planId: String(plan._id) } })).status, 201);
    assert.equal((await http.post('/api/subscription/pause', { ...as(fresh._id), body: { reason: 'dispute' } })).status, 200);
    assert.equal((await http.post('/api/subscription/activate', { ...as(fresh._id), body: {} })).status, 200);
    assert.equal((await http.post('/api/subscription/cancel', { as: w.ownerA, body: { reason: 'closing' } })).status, 200);
    assert.equal((await http.post('/api/subscription/plan-change-request', { as: w.ownerB, body: { planId: String(other._id) } })).status, 201);
    assert.equal((await http.post('/api/subscription/change-plan', { ...as(w.B._id), body: { planId: String(other._id), force: true } })).status, 200);
    assert.equal((await http.post('/api/subscription/expire', { ...as(fresh._id), body: {} })).status, 200);
    const report = await audit();
    assert.deepEqual(report.checks.filter((c) => c.count > 0), []);
    assert.ok(report.totals.events >= 8);
  });

  const CASES = [
    ['subscription → plan exists', async () => Plan.collection.deleteOne({ _id: plan._id })],
    ['subscription → institute exists', async () => Institute.collection.deleteOne({ _id: w.B._id })],
    ['event → subscription exists', async () => SubscriptionEvent.collection.insertOne({ instituteId: w.A._id, subscriptionId: new Plan()._id, type: 'TRIAL_STARTED', actorType: 'system', createdAt: new Date() })],
    ['event tenant equals its subscription tenant', async () => SubscriptionEvent.collection.updateOne({ subscriptionId: subA._id }, { $set: { instituteId: w.B._id } })],
    ['event → plans exist', async () => SubscriptionEvent.collection.updateOne({ subscriptionId: subA._id }, { $set: { toPlanId: new Plan()._id } })],
    ['event → institute exists', async () => SubscriptionEvent.collection.updateOne({ subscriptionId: subA._id }, { $set: { instituteId: new Plan()._id } })],
    ['plan entitlement → plan exists', async () => PlanEntitlement.collection.insertOne({ planId: new Plan()._id, key: 'branches.max', type: 'number', limit: 1 })],
    ['at most one effective subscription per institute', async () => {
      await db.mongoose.connection.pool.query('DROP INDEX idx_subscription_one_effective');
      await Subscription.collection.insertOne({ instituteId: w.A._id, planId: plan._id, status: 'active', startedAt: new Date() });
    }],
    ['plan codes are unique (case-insensitive)', async () => {
      await db.mongoose.connection.pool.query('DROP INDEX idx_plan_code_unique');
      await Plan.collection.insertOne({ name: 'Dup', code: 'growth', currency: 'INR', priceMinor: 1, status: 'inactive', billingInterval: 'monthly' });
    }],
    ['one entitlement row per plan and key', async () => {
      await db.mongoose.connection.pool.query('DROP INDEX idx_plan_entitlement_unique');
      await PlanEntitlement.collection.insertOne({ planId: plan._id, key: 'branches.max', type: 'number', limit: 2 });
    }],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { status: 'trialing' } })],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { status: 'cancelled' } })],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { status: 'paused' } })],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { cancelAtPeriodEnd: true } })],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { status: 'bogus' } })],
    ['subscription status ⇄ dates', async () => Subscription.collection.updateOne({ _id: subA._id }, { $set: { currentPeriodEnd: new Date(0) } })],
    ['plans: money, currency, status', async () => Plan.collection.updateOne({ _id: plan._id }, { $set: { priceMinor: 9.99 } })],
    ['plans: money, currency, status', async () => Plan.collection.updateOne({ _id: plan._id }, { $set: { priceMinor: -5 } })],
    ['plans: money, currency, status', async () => Plan.collection.updateOne({ _id: plan._id }, { $set: { currency: 'RUPEE' } })],
    ['plans: money, currency, status', async () => Plan.collection.updateOne({ _id: plan._id }, { $set: { status: 'live' } })],
    ['plan entitlements match the catalog', async () => PlanEntitlement.collection.insertOne({ planId: plan._id, key: 'hack.max', type: 'number', limit: 1 })],
    ['plan entitlements match the catalog', async () => PlanEntitlement.collection.updateOne({ planId: plan._id, key: 'branches.max' }, { $set: { limit: -1 } })],
    ['plan entitlements match the catalog', async () => PlanEntitlement.collection.updateOne({ planId: plan._id, key: 'ai_assistant.enabled' }, { $unset: { enabled: '' } })],
    ['plan entitlements match the catalog', async () => PlanEntitlement.collection.updateOne({ planId: plan._id, key: 'branches.max' }, { $set: { type: 'boolean' } })],
    ['an active plan grants something', async () => PlanEntitlement.collection.deleteMany({ planId: plan._id })],
    ['every subscription has history', async () => SubscriptionEvent.collection.deleteMany({ subscriptionId: subB._id })],
    ['required indexes exist', async () => db.mongoose.connection.pool.query('DROP INDEX idx_subscription_one_effective')],
  ];

  CASES.forEach(([name, corrupt], i) => {
    test(`detects corruption #${i + 1}: ${name}`, async () => {
      const connection = db.mongoose.connection;
      const client = await connection.pool.connect();
      try {
        await client.query('BEGIN');
        await connection.sessions.run(client, async () => {
      try { await corrupt(); } catch (error) {
        assert.ok(['23503','23514','23502','22P02'].includes(error.code), error.message);
        return;
      }
      const report = await audit();
      const hit = flagged(report, name);
      assert.ok(hit, `no such check: ${name}`);
      assert.ok(hit.count > 0, `"${name}" did not notice (report: ${JSON.stringify(report.checks.filter((c) => c.count))})`);
      assert.equal(report.ok, false);
      assert.ok(hit.samples.length > 0 && hit.samples.every((s) => typeof s === 'string'));
        });
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    });
  });

  test('the audit only reads: nothing changes, and it can be run repeatedly', async () => {
    const snapshot = async () => JSON.stringify([await Plan.find({}).lean(), await PlanEntitlement.find({}).lean(), await Subscription.find({}).unscoped().lean(), await SubscriptionEvent.collection.find({}).toArray()]);
    const before = await snapshot();
    await audit();
    await audit();
    assert.equal(await snapshot(), before);
  });
});
