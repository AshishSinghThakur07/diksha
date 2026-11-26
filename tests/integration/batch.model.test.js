// Module 12 / Sprint 02 — Batch model: structural integrity independent of the service layer.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Branch, createStudent, createTutor } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Branch);
});
after(async () => db.disconnect());
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const baseBatch = (overrides = {}) => ({
  instituteId: w.A._id,
  branchId: w.a1._id,
  name: 'Morning Batch',
  batchCode: 'MB01',
  ...overrides,
});

describe('tenant and branch integrity', () => {
  test('rejects a branch that belongs to a different institute', async () => {
    await assert.rejects(
      Batch.create(baseBatch({ branchId: w.b1._id })), // b1 belongs to institute B
      /Branch not found in this institute/
    );
  });

  test('tenantScope throws on an unscoped query', async () => {
    await Batch.create(baseBatch());
    await assert.rejects(Batch.find({}), /ran without a valid tenant/);
  });

  test('byTenant scopes correctly; a batch from another institute never matches', async () => {
    const b = await Batch.create(baseBatch());
    const fromB = await Batch.findOne({ _id: b._id }).byTenant(w.B._id);
    assert.equal(fromB, null);
    const fromA = await Batch.findOne({ _id: b._id }).byTenant(w.A._id);
    assert.ok(fromA);
  });
});

describe('batch code uniqueness', () => {
  test('a batch code is unique within institute+branch', async () => {
    await Batch.create(baseBatch());
    await assert.rejects(Batch.create(baseBatch()), (err) => err.code === 11000);
  });

  test('the same batch code is allowed in a different branch of the same institute', async () => {
    await Batch.create(baseBatch({ branchId: w.a1._id }));
    const second = await Batch.create(baseBatch({ branchId: w.a2._id }));
    assert.ok(second._id);
  });
});

describe('dates and capacity', () => {
  test('rejects an end date before the start date', async () => {
    await assert.rejects(
      Batch.create(baseBatch({ startDate: new Date('2026-06-01'), endDate: new Date('2026-01-01') })),
      /End date cannot be before the start date/
    );
  });

  test('rejects a capacity lower than the roster already embedded', async () => {
    const s1 = await createStudent(w.A._id, w.a1._id);
    const s2 = await createStudent(w.A._id, w.a1._id);
    await assert.rejects(
      Batch.create(baseBatch({ capacity: 1, students: [{ studentId: s1._id }, { studentId: s2._id }] })),
      /Capacity cannot be lower/
    );
  });

  test('rejects capacity outside 1..500 and non-integers', async () => {
    await assert.rejects(Batch.create(baseBatch({ batchCode: 'C0', capacity: 0 })), /Capacity must be a whole number/);
    await assert.rejects(Batch.create(baseBatch({ batchCode: 'C501', capacity: 501 })), /Capacity must be a whole number/);
  });
});

describe('roster invariants', () => {
  test('rejects a duplicate student in the embedded roster', async () => {
    const s = await createStudent(w.A._id, w.a1._id);
    await assert.rejects(
      Batch.create(baseBatch({ students: [{ studentId: s._id }, { studentId: s._id }] })),
      /cannot be enrolled twice/
    );
  });

  test('rejects a duplicate tutor in the embedded roster', async () => {
    const t = await createTutor(w.A._id);
    await assert.rejects(
      Batch.create(baseBatch({ tutors: [{ tutorId: t._id }, { tutorId: t._id }] })),
      /cannot be assigned twice/
    );
  });
});
