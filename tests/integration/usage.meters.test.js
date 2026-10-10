// Module 07 / Sprint 07 — usage meters: usage is COUNTED from real documents (never stored), per tenant, and a plan change
// cannot silently leave an institute above a limit.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { User, Branch, Subscription, Plan, createPlan, createUser, createBranch, createInstitute } = require('../helpers/factories');
const { src } = require('../helpers/server');

const usage = src('subscription/usage');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

describe('interim meters count real documents, per tenant', () => {
  test('branches, students, tutors and administrators', async () => {
    assert.deepEqual(
      {
        branches: await usage.getUsage(w.A._id, 'branches'),
        students: await usage.getUsage(w.A._id, 'students'),
        tutors: await usage.getUsage(w.A._id, 'tutors'),
        admins: await usage.getUsage(w.A._id, 'admins'),
      },
      { branches: 3, students: 1, tutors: 1, admins: 4 } // admins = the owner + three branch admins
    );
    assert.equal(await usage.getUsage(w.B._id, 'branches'), 2);
    assert.equal(await usage.getUsage(w.B._id, 'admins'), 2);
    assert.equal(await usage.getUsage(w.B._id, 'students'), 0);
  });

  test('another tenant\'s data never leaks into the count', async () => {
    const before = await usage.getUsage(w.A._id, 'students');
    for (let i = 0; i < 5; i += 1) await createUser(w.B._id, 'student');
    assert.equal(await usage.getUsage(w.A._id, 'students'), before);
    assert.equal(await usage.getUsage(w.B._id, 'students'), 5);
  });

  test('archived branches no longer occupy the plan; suspended ones still do', async () => {
    await Branch.updateOne({ _id: w.a3._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 2);
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 2);
  });

  test('inactive and archived accounts do not count; suspended ones do', async () => {
    const s1 = await createUser(w.A._id, 'student');
    const s2 = await createUser(w.A._id, 'student');
    const s3 = await createUser(w.A._id, 'student');
    assert.equal(await usage.getUsage(w.A._id, 'students'), 4);
    await User.updateOne({ _id: s1._id }, { status: 'inactive' });
    await User.updateOne({ _id: s2._id }, { status: 'archived' });
    await User.updateOne({ _id: s3._id }, { status: 'suspended' });
    assert.equal(await usage.getUsage(w.A._id, 'students'), 2);
  });

  test('usage reflects the data immediately — nothing is cached or stored', async () => {
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 3);
    await createBranch(w.A._id, { name: 'Fourth' });
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 4);
  });

  test('an institute with no data uses zero', async () => {
    const empty = await createInstitute();
    const snapshot = await usage.getUsageSnapshot(empty._id);
    assert.deepEqual(snapshot, { 'branches.max': 0, 'students.max': 0, 'tutors.max': 0, 'admins.max': 0, 'storage.max': null });
  });
});

describe('looking usage up', () => {
  test('an unknown meter reports null (unknown), never 0', async () => {
    assert.equal(await usage.getUsage(w.A._id, 'nope'), null);
    assert.equal(await usage.getUsage(w.A._id, '__proto__'), null);
  });

  test('an entitlement without a meter (storage) or a boolean one is unmetered → null', async () => {
    assert.equal(await usage.getUsageForEntitlement(w.A._id, 'storage.max'), null);
    assert.equal(await usage.getUsageForEntitlement(w.A._id, 'ai_assistant.enabled'), null);
    assert.equal(await usage.getUsageForEntitlement(w.A._id, 'unknown.max'), null);
  });

  test('a meter returning garbage is treated as unknown, not as a number', async () => {
    for (const [i, bad] of [-1, 1.5, NaN, Infinity, '3', undefined, null].entries()) {
      usage.registerMeter(`garbage${i}`, async () => bad);
      assert.equal(await usage.getUsage(w.A._id, `garbage${i}`), null, `value ${String(bad)}`);
    }
  });

  test('the snapshot covers every numeric entitlement', async () => {
    assert.deepEqual(await usage.getUsageSnapshot(w.A._id), {
      'branches.max': 3, 'students.max': 1, 'tutors.max': 1, 'admins.max': 4, 'storage.max': null,
    });
  });
});

describe('registering meters (the extension point for future modules)', () => {
  test('a new module registers its own meter; duplicates need an explicit replace', async () => {
    usage.registerMeter('batches', async () => 7);
    assert.equal(usage.hasMeter('batches'), true);
    assert.equal(await usage.getUsage(w.A._id, 'batches'), 7);
    assert.throws(() => usage.registerMeter('batches', async () => 8), /already registered/);
    usage.registerMeter('batches', async () => 8, { replace: true });
    assert.equal(await usage.getUsage(w.A._id, 'batches'), 8);
  });

  test('bad registrations are programmer errors', () => {
    assert.throws(() => usage.registerMeter('', async () => 1), TypeError);
    assert.throws(() => usage.registerMeter(5, async () => 1), TypeError);
    assert.throws(() => usage.registerMeter('x', 'not a function'), TypeError);
  });
});

describe('a plan change cannot leave the institute over a limit', () => {
  const planWith = (entitlements) => createPlan({}, entitlements);
  const conflictsOf = (err) => err.details.conflicts.map((c) => c.key).sort();

  test('a plan that fits passes', async () => {
    const plan = await planWith({ 'branches.max': 3, 'students.max': 1, 'tutors.max': 1, 'admins.max': 4 });
    await usage.assertUsageFitsPlan(w.A._id, plan);
  });

  test('unlimited limits always fit', async () => {
    const plan = await planWith({ 'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null });
    await usage.assertUsageFitsPlan(w.A._id, plan);
  });

  test('every exceeded limit is reported, with the safe numbers', async () => {
    const plan = await planWith({ 'branches.max': 1, 'students.max': 500, 'tutors.max': 0 });
    await assert.rejects(
      () => usage.assertUsageFitsPlan(w.A._id, plan),
      (err) => {
        assert.equal(err.statusCode, 409);
        assert.equal(err.errorCode, 'USAGE_EXCEEDS_NEW_PLAN');
        assert.deepEqual(conflictsOf(err), ['admins.max', 'branches.max', 'tutors.max']); // admins missing → 0, tutors 0
        const branches = err.details.conflicts.find((c) => c.key === 'branches.max');
        assert.deepEqual({ limit: branches.limit, used: branches.used }, { limit: 1, used: 3 });
        return true;
      }
    );
  });

  test('a limit the plan does not mention is 0 — the institute must fit inside what is granted', async () => {
    const plan = await planWith({ 'branches.max': 10 });
    await assert.rejects(() => usage.assertUsageFitsPlan(w.A._id, plan), (err) => conflictsOf(err).includes('students.max'));
  });

  test('exactly at the limit is fine; one over is not', async () => {
    const roomy = { 'students.max': 1, 'tutors.max': 1, 'admins.max': 4 };
    await usage.assertUsageFitsPlan(w.A._id, await planWith({ ...roomy, 'branches.max': 3 }));
    const tight = await planWith({ ...roomy, 'branches.max': 2 });
    await assert.rejects(() => usage.assertUsageFitsPlan(w.A._id, tight));
  });

  test('a platform admin may force it — nothing is deleted, only new creations stay blocked', async () => {
    const plan = await planWith({ 'branches.max': 1 });
    await usage.assertUsageFitsPlan(w.A._id, plan, { force: true });
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 3);
  });

  test('another tenant\'s usage is irrelevant', async () => {
    const plan = await planWith({ 'branches.max': 2, 'students.max': 0, 'tutors.max': 0, 'admins.max': 2 });
    await usage.assertUsageFitsPlan(w.B._id, plan); // B: 2 branches, 2 admins, nobody else
  });
});
