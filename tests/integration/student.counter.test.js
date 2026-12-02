// Module 09 / Sprint 02 — the atomic admission-number sequence (Counter) and the append-only audit trail (StudentEvent).

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, createStudent } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Counter = src('models/Counter');
const StudentEvent = src('models/StudentEvent');
const { EVENT_TYPES } = src('models/StudentEvent');
const { AppendOnlyError } = src('utils/schema/appendOnly');
const { TenantScopeError } = src('utils/schema/tenantScope');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Counter, StudentEvent, Student);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

describe('Counter.next — the admission-number sequence', () => {
  test('1, 2, 3 … per institute and key', async () => {
    assert.deepEqual([await Counter.next(w.A._id, 'admission:2026'), await Counter.next(w.A._id, 'admission:2026'), await Counter.next(w.A._id, 'admission:2026')], [1, 2, 3]);
  });

  test('independent per year (key) and per institute', async () => {
    await Counter.next(w.A._id, 'admission:2026');
    await Counter.next(w.A._id, 'admission:2026');
    assert.equal(await Counter.next(w.A._id, 'admission:2027'), 1, 'a new year starts again');
    assert.equal(await Counter.next(w.B._id, 'admission:2026'), 1, 'another institute has its own sequence');
    assert.equal(await Counter.next(w.A._id, 'admission:2026'), 3);
  });

  test('forty simultaneous requests receive forty DIFFERENT numbers, with no gaps', async () => {
    const numbers = await Promise.all(Array.from({ length: 40 }, () => Counter.next(w.A._id, 'admission:2026')));
    assert.equal(new Set(numbers).size, 40, 'a number was issued twice');
    assert.deepEqual([...numbers].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1));
  });

  test('two simultaneous FIRST requests (both try to insert the counter) both succeed with different numbers', async () => {
    for (let round = 0; round < 5; round += 1) {
      const key = `admission:${3000 + round}`;
      const numbers = await Promise.all(Array.from({ length: 12 }, () => Counter.next(w.A._id, key)));
      assert.equal(new Set(numbers).size, 12, `round ${round}`);
    }
  });

  test('the counter is tenant-scoped: it needs a valid institute, and a counter is never shared', async () => {
    await assert.rejects(() => Counter.next(undefined, 'admission:2026'), TenantScopeError);
    await assert.rejects(() => Counter.next('not-an-id', 'admission:2026'), TenantScopeError);
    await Counter.next(w.A._id, 'admission:2026');
    assert.equal(await Counter.countDocuments({}).byTenant(w.A._id), 1);
    assert.equal(await Counter.countDocuments({}).byTenant(w.B._id), 0);
  });

  test('exactly one counter document exists per (institute, key) however many numbers were issued', async () => {
    await Promise.all(Array.from({ length: 15 }, () => Counter.next(w.A._id, 'admission:2026')));
    assert.equal(await Counter.countDocuments({ key: 'admission:2026' }).byTenant(w.A._id), 1);
    assert.equal((await Counter.findOne({ key: 'admission:2026' }).byTenant(w.A._id).lean()).seq, 15);
  });
});

describe('StudentEvent — append-only audit trail', () => {
  let student;
  beforeEach(async () => { student = await createStudent(w.A._id, w.a1._id); });
  const event = (overrides = {}) => ({
    instituteId: w.A._id, branchId: w.a1._id, studentId: student._id,
    type: 'STUDENT_CREATED', actorId: w.ownerA._id, actorRole: 'INSTITUTE_ADMIN', ...overrides,
  });
  const reject = (promise, path) => assert.rejects(promise, (err) => err.name === 'ValidationError' && Object.hasOwn(err.errors, path), path);

  test('the four implemented event types — and none for documents', () => {
    assert.deepEqual([...EVENT_TYPES].sort(), ['STUDENT_ARCHIVED', 'STUDENT_CREATED', 'STUDENT_STATUS_CHANGED', 'STUDENT_UPDATED']);
    assert.ok(!EVENT_TYPES.some((t) => /DOCUMENT/.test(t)));
  });

  test('a valid event is stored with the server time, ids and field NAMES only', async () => {
    const e = await StudentEvent.create(event({ type: 'STUDENT_UPDATED', fields: ['phone', 'address.city'] }));
    assert.ok(e.createdAt);
    assert.equal(e.updatedAt, undefined, 'an event has no update time: it never changes');
    assert.deepEqual([...e.fields], ['phone', 'address.city']);
    const keys = Object.keys(e.toObject()).sort();
    assert.ok(!keys.some((k) => /name|email|phone|address|birth|contact/i.test(k)), `an event stores no personal value: ${keys}`);
  });

  test('a status change records both statuses and an optional reason', async () => {
    const e = await StudentEvent.create(event({ type: 'STUDENT_STATUS_CHANGED', fromStatus: 'active', toStatus: 'withdrawn', reason: 'Moved city' }));
    assert.deepEqual([e.fromStatus, e.toStatus, e.reason], ['active', 'withdrawn', 'Moved city']);
  });

  test('validation: type, actor, statuses, field names, reason length', async () => {
    await reject(StudentEvent.create(event({ type: 'STUDENT_DELETED' })), 'type');
    await reject(StudentEvent.create(event({ actorId: undefined })), 'actorId');
    await reject(StudentEvent.create(event({ actorRole: undefined })), 'actorRole');
    await reject(StudentEvent.create(event({ studentId: undefined })), 'studentId');
    await reject(StudentEvent.create(event({ toStatus: 'archived' })), 'toStatus');
    await reject(StudentEvent.create(event({ fields: ['<script>'] })), 'fields.0');
    await reject(StudentEvent.create(event({ fields: Array.from({ length: 21 }, (_, i) => `f${i}`) })), 'fields');
    await reject(StudentEvent.create(event({ reason: 'x'.repeat(201) })), 'reason');
  });

  test('it can never be changed or removed through the application', async () => {
    const e = await StudentEvent.create(event());
    await assert.rejects(() => StudentEvent.updateOne({ _id: e._id }, { $set: { type: 'STUDENT_UPDATED' } }).byTenant(w.A._id), AppendOnlyError);
    await assert.rejects(() => StudentEvent.findOneAndUpdate({ _id: e._id }, { $set: { reason: 'x' } }).byTenant(w.A._id), AppendOnlyError);
    await assert.rejects(() => StudentEvent.deleteOne({ _id: e._id }).byTenant(w.A._id), AppendOnlyError);
    await assert.rejects(() => StudentEvent.deleteMany({}).byTenant(w.A._id), AppendOnlyError);
    const stored = await StudentEvent.findById(e._id).byTenant(w.A._id);
    stored.reason = 'rewritten';
    await assert.rejects(() => stored.save(), AppendOnlyError);
    await assert.rejects(() => stored.deleteOne(), AppendOnlyError);
    assert.equal((await StudentEvent.findById(e._id).byTenant(w.A._id).lean()).reason, '');
  });

  test('it is tenant-scoped', async () => {
    await StudentEvent.create(event());
    await assert.rejects(() => StudentEvent.find({}), TenantScopeError);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.B._id), 0);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 1);
  });
});
