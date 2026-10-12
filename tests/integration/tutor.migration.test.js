// Module 11 / Sprint 02 — the migration script and its REPLAY: the tutor collections and their indexes come into existence exactly as the
// schemas declare them, idempotently, from an empty database, without creating, converting or deleting any record.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Tutor, TutorBranchAssignment, User } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const Counter = src('models/Counter');
const TutorEvent = src('models/TutorEvent');
const { migrateTutors, MODELS } = require(path.join(serverDir, 'scripts', 'migrate-tutors'));

before(async () => {
  await db.connect();
});
after(db.disconnect);

/** A genuinely empty start: the collections themselves are gone, not just their documents. */
const dropTutorCollections = async () => {
  for (const model of MODELS) await model.collection.drop().catch((err) => { if (err.codeName !== 'NamespaceNotFound') throw err; });
};
const indexesOf = async (model) => (await model.collection.indexes()).map((i) => ({ name: i.name, key: i.key, unique: !!i.unique, partial: i.partialFilterExpression || null })).sort((a, b) => a.name.localeCompare(b.name));
const snapshot = async () => ({
  tutors: await indexesOf(Tutor),
  tutor_branch_assignments: await indexesOf(TutorBranchAssignment),
  tutor_events: await indexesOf(TutorEvent),
  counters: await indexesOf(Counter),
});

beforeEach(async () => {
  await dropTutorCollections();
  await db.clear();
});

describe('migrate-tutors', () => {
  test('from an empty database: every collection and every declared index is created', async () => {
    const report = await migrateTutors();
    assert.equal(report.indexesSynced, true);
    assert.equal(report.dryRun, false);
    assert.deepEqual(Object.keys(report.collections).sort(), ['counters', 'tutor_branch_assignments', 'tutor_events', 'tutors']);

    const names = (collection) => report.collections[collection].indexes;
    assert.deepEqual(names('tutors'), [
      '_id_', 'idx_tutor_institute_code_unique', 'idx_tutor_institute_linked_user_unique', 'idx_tutor_institute_list', 'idx_tutor_institute_search',
    ]);
    assert.deepEqual(names('tutor_branch_assignments'), [
      '_id_', 'idx_tutor_branch_assignment_branch', 'idx_tutor_branch_assignment_tutor', 'idx_tutor_branch_assignment_unique',
    ]);
    assert.deepEqual(names('tutor_events'), ['_id_', 'idx_tutor_event_institute_time', 'idx_tutor_event_tutor_time']);
    assert.deepEqual(names('counters'), ['_id_', 'idx_counter_institute_key_unique']);
  });

  test('the indexes that carry correctness are really unique, and the linked-user index is partial', async () => {
    await migrateTutors();
    const tutors = Object.fromEntries((await indexesOf(Tutor)).map((i) => [i.name, i]));
    assert.equal(tutors.idx_tutor_institute_code_unique.unique, true);
    assert.deepEqual(tutors.idx_tutor_institute_code_unique.key, { instituteId: 1, tutorCode: 1 });
    assert.equal(tutors.idx_tutor_institute_linked_user_unique.unique, true);
    assert.deepEqual(tutors.idx_tutor_institute_linked_user_unique.partial, { linkedUserId: { $type: 'objectId' } });
    const assignments = Object.fromEntries((await indexesOf(TutorBranchAssignment)).map((i) => [i.name, i]));
    assert.equal(assignments.idx_tutor_branch_assignment_unique.unique, true);
    assert.deepEqual(assignments.idx_tutor_branch_assignment_unique.key, { instituteId: 1, tutorId: 1, branchId: 1 });
  });

  test('REPLAY: running it again — and again — changes nothing', async () => {
    await migrateTutors();
    const first = await snapshot();
    const second = await migrateTutors();
    const third = await migrateTutors();
    assert.deepEqual(await snapshot(), first);
    for (const report of [second, third]) {
      for (const [name, c] of Object.entries(report.collections)) assert.deepEqual([c.toCreate, c.toDrop], [[], []], `${name}: a replay found something to change`);
      assert.equal(report.indexesSynced, true);
    }
  });

  test('a dry run reports what it WOULD create and writes nothing', async () => {
    const report = await migrateTutors({ dryRun: true });
    assert.equal(report.dryRun, true);
    assert.equal(report.indexesSynced, false);
    assert.ok(report.collections.tutors.toCreate.includes('idx_tutor_institute_code_unique'));
    assert.ok(report.collections.counters.toCreate.includes('idx_counter_institute_key_unique'));
    assert.deepEqual(report.collections.tutor_events.toCreate.sort(), ['idx_tutor_event_institute_time', 'idx_tutor_event_tutor_time']);
    for (const model of MODELS) {
      const indexes = await model.collection.indexes().catch((err) => { if (err.codeName === 'NamespaceNotFound') return []; throw err; });
      assert.ok(indexes.every((i) => i.name === '_id_'), `${model.modelName}: a dry run created an index`);
      assert.equal(await model.collection.countDocuments({}), 0);
    }
  });

  test('after a real run, a dry run has nothing left to do', async () => {
    await migrateTutors();
    const report = await migrateTutors({ dryRun: true });
    for (const c of Object.values(report.collections)) assert.deepEqual([c.toCreate, c.toDrop], [[], []]);
  });

  test('it converges a database that has an unexpected extra index (the schema is the source of truth)', async () => {
    await migrateTutors();
    await Tutor.collection.createIndex({ firstName: 1 }, { name: 'idx_stray' });
    const dry = await migrateTutors({ dryRun: true });
    assert.deepEqual(dry.collections.tutors.toDrop, ['idx_stray']);
    await migrateTutors();
    assert.ok(!(await indexesOf(Tutor)).some((i) => i.name === 'idx_stray'));
  });

  test('it never creates, converts or deletes a record — login accounts of role "teacher" are only COUNTED', async () => {
    const w = await build();
    const accounts = await User.countDocuments({ role: 'teacher' });
    assert.ok(accounts >= 1, 'the world has a teacher account');
    const before = await Promise.all([User.countDocuments({}), Tutor.countDocuments({}).unscoped(), Counter.countDocuments({}).unscoped()]);
    const report = await migrateTutors();
    assert.equal(report.teacherAccounts, accounts);
    assert.deepEqual(await Promise.all([User.countDocuments({}), Tutor.countDocuments({}).unscoped(), Counter.countDocuments({}).unscoped()]), before);
    assert.equal(await Tutor.countDocuments({}).unscoped(), 0, 'no tutor record appeared');
    assert.ok(w.tutorA1, 'the account still exists, untouched');
  });

  test('the unique indexes work after a migration (the whole point of running it)', async () => {
    const w = await build();
    await migrateTutors();
    const doc = { instituteId: w.A._id, tutorCode: 'TUT-2026-0001', firstName: 'Anita', phone: '9876543210' };
    await Tutor.create(doc);
    await assert.rejects(() => Tutor.create({ ...doc, firstName: 'Other', phone: '9000000000' }), (err) => err.code === 11000);
  });
});
