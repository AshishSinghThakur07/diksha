// Module 09 / Sprint 02 — the migration script and its REPLAY: the student collections and their indexes come into existence exactly as the
// schemas declare them, idempotently, from an empty database, without creating, converting or deleting any record.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, User } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const Counter = src('models/Counter');
const StudentEvent = src('models/StudentEvent');
const { migrateStudents, MODELS } = require(path.join(serverDir, 'scripts', 'migrate-students'));

before(async () => {
  await db.connect();
});
after(db.disconnect);

/** A genuinely empty start: the collections themselves are gone, not just their documents. */
const dropStudentCollections = async () => {
  for (const model of MODELS) await model.collection.drop().catch((err) => { if (err.codeName !== 'NamespaceNotFound') throw err; });
};
const indexesOf = async (model) => (await model.collection.indexes()).map((i) => ({ name: i.name, key: i.key, unique: !!i.unique, partial: i.partialFilterExpression || null })).sort((a, b) => a.name.localeCompare(b.name));
const snapshot = async () => ({ students: await indexesOf(Student), counters: await indexesOf(Counter), student_events: await indexesOf(StudentEvent) });

beforeEach(async () => {
  await dropStudentCollections();
  await db.clear();
});

describe('migrate-students', () => {
  test('from an empty database: every collection and every declared index is created', async () => {
    const report = await migrateStudents();
    assert.equal(report.indexesSynced, true);
    assert.equal(report.dryRun, false);
    assert.deepEqual(Object.keys(report.collections).sort(), ['counters', 'student_events', 'students']);

    const names = (collection) => report.collections[collection].indexes;
    assert.deepEqual(names('students'), [
      '_id_', 'idx_student_branch_list', 'idx_student_institute_admission_unique', 'idx_student_institute_dedupe_unique', 'idx_student_institute_list', 'idx_student_institute_search',
    ]);
    assert.deepEqual(names('counters'), ['_id_', 'idx_counter_institute_key_unique']);
    assert.deepEqual(names('student_events'), ['_id_', 'idx_student_event_institute_time', 'idx_student_event_student_time']);
  });

  test('the indexes that carry correctness are really unique, and the duplicate key is a partial index', async () => {
    await migrateStudents();
    const students = Object.fromEntries((await indexesOf(Student)).map((i) => [i.name, i]));
    assert.equal(students.idx_student_institute_admission_unique.unique, true);
    assert.deepEqual(students.idx_student_institute_admission_unique.key, { instituteId: 1, admissionNumber: 1 });
    assert.equal(students.idx_student_institute_dedupe_unique.unique, true);
    assert.deepEqual(students.idx_student_institute_dedupe_unique.partial, { dedupeKey: { $type: 'string' } });
    const counters = Object.fromEntries((await indexesOf(Counter)).map((i) => [i.name, i]));
    assert.equal(counters.idx_counter_institute_key_unique.unique, true);
  });

  test('REPLAY: running it again — and again — changes nothing', async () => {
    await migrateStudents();
    const first = await snapshot();
    const second = await migrateStudents();
    const third = await migrateStudents();
    assert.deepEqual(await snapshot(), first);
    for (const report of [second, third]) {
      for (const [name, c] of Object.entries(report.collections)) assert.deepEqual([c.toCreate, c.toDrop], [[], []], `${name}: a replay found something to change`);
      assert.equal(report.indexesSynced, true);
    }
  });

  test('a dry run reports what it WOULD create and writes nothing', async () => {
    const report = await migrateStudents({ dryRun: true });
    assert.equal(report.dryRun, true);
    assert.equal(report.indexesSynced, false);
    assert.ok(report.collections.students.toCreate.includes('idx_student_institute_admission_unique'));
    assert.ok(report.collections.counters.toCreate.includes('idx_counter_institute_key_unique'));
    assert.deepEqual(report.collections.student_events.toCreate, ['idx_student_event_institute_time', 'idx_student_event_student_time']);
    // nothing was written: no index beyond the built-in _id one, no document
    for (const model of MODELS) {
      const indexes = await model.collection.indexes().catch((err) => { if (err.codeName === 'NamespaceNotFound') return []; throw err; });
      assert.ok(indexes.every((i) => i.name === '_id_'), `${model.modelName}: a dry run created an index`);
      assert.equal(await model.collection.countDocuments({}), 0);
    }
  });

  test('after a real run, a dry run has nothing left to do', async () => {
    await migrateStudents();
    const report = await migrateStudents({ dryRun: true });
    for (const c of Object.values(report.collections)) assert.deepEqual([c.toCreate, c.toDrop], [[], []]);
  });

  test('it converges a database that has an unexpected extra index (the schema is the source of truth)', async () => {
    await migrateStudents();
    await Student.collection.createIndex({ firstName: 1 }, { name: 'idx_stray' });
    const dry = await migrateStudents({ dryRun: true });
    assert.deepEqual(dry.collections.students.toDrop, ['idx_stray']);
    await migrateStudents();
    assert.ok(!(await indexesOf(Student)).some((i) => i.name === 'idx_stray'));
  });

  test('it never creates, converts or deletes a record — login accounts are only COUNTED', async () => {
    const w = await build();
    const accounts = await User.countDocuments({ role: 'student' });
    assert.ok(accounts >= 1, 'the world has a student account');
    const before = await Promise.all([User.countDocuments({}), Student.countDocuments({}).unscoped(), Counter.countDocuments({}).unscoped()]);
    const report = await migrateStudents();
    assert.equal(report.studentAccounts, accounts);
    assert.deepEqual(await Promise.all([User.countDocuments({}), Student.countDocuments({}).unscoped(), Counter.countDocuments({}).unscoped()]), before);
    assert.equal(await Student.countDocuments({}).unscoped(), 0, 'no student record appeared');
    assert.ok(w.studentA1, 'the account still exists, untouched');
  });

  test('the unique indexes work after a migration (the whole point of running it)', async () => {
    const w = await build();
    await migrateStudents();
    const doc = { instituteId: w.A._id, branchId: w.a1._id, admissionNumber: 'STU-2026-0001', firstName: 'Ravi', phone: '9876543210' };
    await Student.create(doc);
    await assert.rejects(() => Student.create({ ...doc, firstName: 'Other', phone: '9000000000' }), (err) => err.code === 11000);
  });
});
