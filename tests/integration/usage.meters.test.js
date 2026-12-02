// Module 07 / Sprint 07 — usage meters: usage is COUNTED from real documents (never stored), per tenant, and a plan change
// cannot silently leave an institute above a limit.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { User, Branch, Student, Subscription, Plan, createPlan, createUser, createBranch, createInstitute, createStudent } = require('../helpers/factories');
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

describe('meters count real documents, per tenant', () => {
  test('branches, students, tutors and administrators', async () => {
    assert.deepEqual(
      {
        branches: await usage.getUsage(w.A._id, 'branches'),
        students: await usage.getUsage(w.A._id, 'students'),
        tutors: await usage.getUsage(w.A._id, 'tutors'),
        admins: await usage.getUsage(w.A._id, 'admins'),
      },
      // students = student RECORDS (Module 09): the world has a student LOGIN account but no student record, so nothing is used.
      // admins = the owner + three branch admins
      { branches: 3, students: 0, tutors: 1, admins: 4 }
    );
    assert.equal(await usage.getUsage(w.B._id, 'branches'), 2);
    assert.equal(await usage.getUsage(w.B._id, 'admins'), 2);
    assert.equal(await usage.getUsage(w.B._id, 'students'), 0);
  });

  test('another tenant\'s data never leaks into the count', async () => {
    const before = await usage.getUsage(w.A._id, 'students');
    for (let i = 0; i < 5; i += 1) await createStudent(w.B._id, w.b1._id);
    assert.equal(await usage.getUsage(w.A._id, 'students'), before);
    assert.equal(await usage.getUsage(w.B._id, 'students'), 5);
  });

  test('the student meter counts RECORDS, never login accounts', async () => {
    await createUser(w.A._id, 'student'); // another student login account
    assert.equal(await usage.getUsage(w.A._id, 'students'), 0, 'accounts are not students');
    await createStudent(w.A._id, w.a1._id);
    assert.equal(await usage.getUsage(w.A._id, 'students'), 1);
  });

  test('only ENROLLED students occupy a seat: active, inactive and suspended count; completed, withdrawn and archived do not', async () => {
    const ended = (status) => ({ status, enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-12-01'), endReason: status }] });
    await createStudent(w.A._id, w.a1._id);                                  // active
    await createStudent(w.A._id, w.a1._id, { status: 'inactive' });
    await createStudent(w.A._id, w.a2._id, { status: 'suspended' });
    assert.equal(await usage.getUsage(w.A._id, 'students'), 3);
    await createStudent(w.A._id, w.a1._id, ended('completed'));
    await createStudent(w.A._id, w.a1._id, ended('withdrawn'));
    await createStudent(w.A._id, w.a1._id, { archivedAt: new Date() });      // archived (an enrolled record that was retired)
    assert.equal(await usage.getUsage(w.A._id, 'students'), 3, 'ended and archived students are free again');
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 6, 'but every record still exists — nothing is deleted');
  });

  test('archived branches no longer occupy the plan; suspended ones still do', async () => {
    await Branch.updateOne({ _id: w.a3._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 2);
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 2);
  });

  test('inactive and archived tutor accounts do not count; suspended ones do', async () => {
    const t1 = await createUser(w.A._id, 'teacher');
    const t2 = await createUser(w.A._id, 'teacher');
    const t3 = await createUser(w.A._id, 'teacher');
    assert.equal(await usage.getUsage(w.A._id, 'tutors'), 4);
    await User.updateOne({ _id: t1._id }, { status: 'inactive' });
    await User.updateOne({ _id: t2._id }, { status: 'archived' });
    await User.updateOne({ _id: t3._id }, { status: 'suspended' });
    assert.equal(await usage.getUsage(w.A._id, 'tutors'), 2);
  });

  test('usage reflects the data immediately — nothing is cached or stored', async () => {
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 3);
    await createBranch(w.A._id, { name: 'Fourth' });
    assert.equal(await usage.getUsage(w.A._id, 'branches'), 4);
  });

  test('an institute with no data uses zero', async () => {
    const empty = await createInstitute();
    const snapshot = await usage.getUsageSnapshot(empty._id);
    assert.deepEqual(snapshot, { 'branches.max': 0, 'students.max': 0, 'tutors.max': 0, 'admins.max': 0, 'storage.max': 0, 'batches.max': 0 });
  });
});

describe('looking usage up', () => {
  test('an unknown meter reports null (unknown), never 0', async () => {
    assert.equal(await usage.getUsage(w.A._id, 'nope'), null);
    assert.equal(await usage.getUsage(w.A._id, '__proto__'), null);
  });

  test('storage and batch usage are measured, while a boolean entitlement returns null', async () => {
    assert.equal(await usage.getUsageForEntitlement(w.A._id, 'storage.max'), 0);
    assert.equal(await usage.getUsageForEntitlement(w.A._id, 'batches.max'), 0);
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
      'branches.max': 3, 'students.max': 0, 'tutors.max': 1, 'admins.max': 4, 'storage.max': 0, 'batches.max': 0,
    });
  });
});

describe('registering meters (the extension point for future modules)', () => {
  test('a new module registers its own meter; duplicates need an explicit replace', async () => {
    usage.registerMeter('classrooms', async () => 7);
    assert.equal(usage.hasMeter('classrooms'), true);
    assert.equal(await usage.getUsage(w.A._id, 'classrooms'), 7);
    assert.throws(() => usage.registerMeter('classrooms', async () => 8), /already registered/);
    usage.registerMeter('classrooms', async () => 8, { replace: true });
    assert.equal(await usage.getUsage(w.A._id, 'classrooms'), 8);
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
    await assert.rejects(() => usage.assertUsageFitsPlan(w.A._id, plan), (err) => conflictsOf(err).includes('tutors.max') && !conflictsOf(err).includes('students.max'),
      'tutors are in use (1) and the plan grants none; no students are in use, so a plan with no student allowance still fits');
    await createStudent(w.A._id, w.a1._id);
    await assert.rejects(() => usage.assertUsageFitsPlan(w.A._id, plan), (err) => conflictsOf(err).includes('students.max'),
      'once a student exists, a plan that grants no student seats no longer fits');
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
