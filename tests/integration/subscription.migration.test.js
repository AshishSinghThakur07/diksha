// Module 07 / Sprint 07 — the migration script and the development seeds: existing institutes come under the subscription
// model explicitly (the operator names the plan), idempotently, without touching their data.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Subscription, Plan, Branch, createPlan, createInstitute, provisionSubscription } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const path = require('path');

const { migrateSubscriptions } = require(path.join(serverDir, 'scripts', 'migrate-subscriptions'));
const { seedDevPlans, DEV_PLANS } = require(path.join(serverDir, 'seeds', 'devPlans'));
const { seedDevSubscriptions, clearDevSubscriptions } = require(path.join(serverDir, 'seeds', 'devSubscriptions'));
const SubscriptionEvent = src('models/SubscriptionEvent');


let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan, SubscriptionEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const events = (instituteId) => SubscriptionEvent.find({}).byTenant(instituteId).lean();
const subs = (instituteId) => Subscription.find({}).byTenant(instituteId).lean();

describe('migrate-subscriptions', () => {
  test('the plan must be named, must exist and must be active — the code never guesses', async () => {
    await assert.rejects(() => migrateSubscriptions({}), /plan code is required/i);
    await assert.rejects(() => migrateSubscriptions({ planCode: 'NOPE' }), /does not exist/);
    await createPlan({ code: 'DRAFT', status: 'inactive' });
    await assert.rejects(() => migrateSubscriptions({ planCode: 'DRAFT' }), /inactive/);
  });

  test('a dry run reports and writes nothing', async () => {
    await createPlan({ code: 'STARTER' });
    const report = await migrateSubscriptions({ planCode: 'starter', dryRun: true });
    assert.deepEqual({ scanned: report.scanned, migrated: report.migrated, plan: report.plan, indexesSynced: report.indexesSynced }, { scanned: 3, migrated: 3, plan: 'STARTER', indexesSynced: false });
    assert.equal(await Subscription.countDocuments({}).unscoped(), 0);
  });

  test('every institute without a subscription gets an ACTIVE one, with a recorded event', async () => {
    const plan = await createPlan({ code: 'STARTER' });
    const report = await migrateSubscriptions({ planCode: 'STARTER' });
    assert.equal(report.migrated, 3);
    assert.equal(report.indexesSynced, true);

    for (const institute of [w.A, w.B, w.P]) {
      const [sub] = await subs(institute._id);
      assert.equal(sub.status, 'active');
      assert.equal(String(sub.planId), String(plan._id));
      assert.ok(sub.currentPeriodEnd > sub.currentPeriodStart);
      const [event] = await events(institute._id);
      assert.equal(event.type, 'SUBSCRIPTION_ACTIVATED');
      assert.equal(event.actorType, 'system');
      assert.match(event.reason, /Migrated onto STARTER/);
    }
  });

  test('re-running changes nothing; institutes with ANY history (even an ended one) are left alone', async () => {
    const plan = await createPlan({ code: 'STARTER' });
    await provisionSubscription(w.A._id, plan, { status: 'expired', endedAt: new Date() });
    await migrateSubscriptions({ planCode: 'STARTER' });
    const second = await migrateSubscriptions({ planCode: 'STARTER' });
    assert.deepEqual({ migrated: second.migrated, already: second.alreadySubscribed }, { migrated: 0, already: 3 });
    assert.equal((await subs(w.A._id)).length, 1);
    assert.equal((await subs(w.B._id)).length, 1);
  });

  test('a free (price 0) plan is open-ended', async () => {
    await createPlan({ code: 'FREE', priceMinor: 0 });
    await migrateSubscriptions({ planCode: 'FREE' });
    assert.equal((await subs(w.A._id))[0].currentPeriodEnd, null);
  });

  test('institutes already over the plan are migrated untouched and reported', async () => {
    await createPlan({ code: 'TINY' }, { 'branches.max': 1, 'students.max': 10, 'tutors.max': 10, 'admins.max': 10 });
    const report = await migrateSubscriptions({ planCode: 'TINY' });
    const a = report.overLimit.find((o) => o.institute === 'Institute A');
    assert.ok(a, 'A (3 branches) is reported');
    assert.deepEqual(a.conflicts.map((c) => [c.key, c.limit, c.used]), [['branches.max', 1, 3]]);
    assert.equal(await Branch.countDocuments({}).byTenant(w.A._id), 3); // data untouched
  });

  test('an institute created in between is picked up by the next run', async () => {
    await createPlan({ code: 'STARTER' });
    await migrateSubscriptions({ planCode: 'STARTER' });
    const late = await createInstitute();
    const report = await migrateSubscriptions({ planCode: 'STARTER' });
    assert.equal(report.migrated, 1);
    assert.equal((await subs(late._id)).length, 1);
  });
});

describe('development seeds', () => {
  test('placeholder plans are idempotent and carry the full entitlement set', async () => {
    const first = await seedDevPlans();
    const second = await seedDevPlans();
    assert.deepEqual(Object.keys(second).sort(), DEV_PLANS.map((p) => p.code).sort());
    assert.equal(String(first.FREE._id), String(second.FREE._id));
    assert.equal(await Plan.countDocuments({}), DEV_PLANS.length);
  });

  test('seeded institutes get an active and a trialing subscription, and the cleanup removes them (events included)', async () => {
    const plans = await seedDevPlans();
    const [a, b] = [w.A, w.B];
    const created = await seedDevSubscriptions([a, b], plans);
    assert.deepEqual(created.map((c) => [c.plan, c.status]), [['PROFESSIONAL', 'active'], ['STARTER', 'trialing']]);
    assert.equal((await subs(a._id))[0].status, 'active');
    const trial = (await subs(b._id))[0];
    assert.equal(trial.status, 'trialing');
    assert.ok(trial.trialEnd > trial.trialStart);
    assert.equal((await events(b._id))[0].type, 'TRIAL_STARTED');

    await clearDevSubscriptions([a._id, b._id]);
    assert.equal((await subs(a._id)).length + (await subs(b._id)).length, 0);
    assert.equal((await events(a._id)).length + (await events(b._id)).length, 0);
  });
});
