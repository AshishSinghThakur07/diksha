// Module 17 / Integration Tests — AttendanceSession & AttendanceEvent models, indexes, tenantScope, appendOnly, and analytics aggregation.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Branch, createStudent } = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const AttendanceEvent = src('models/AttendanceEvent');
const Batch = src('models/Batch');
const Timetable = src('models/Timetable');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, AttendanceEvent, Batch, Branch, Timetable);
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('AttendanceSession & AttendanceEvent database integrity', () => {
  test('enforces uniqueness on (instituteId, batchId, dateKey, timetableEntryId) for active sessions and allows re-creation after soft archive', async () => {
    const st = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'ATT-INT-1' });
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Physics A1',
      batchCode: 'PHY-A1',
      students: [{ studentId: st._id }],
      createdBy: w.ownerA._id,
    });

    const tt = await Timetable.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      dayOfWeek: 'MONDAY',
      startTime: '09:00',
      endTime: '10:00',
      startMinutes: 540,
      endMinutes: 600,
      createdBy: w.ownerA._id,
    });

    const daily = await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
      dateKey: '2026-10-12',
      timetableEntryId: null,
      records: [{ studentId: st._id, status: 'present' }],
      createdBy: w.ownerA._id,
    });
    assert.equal(daily.dateKey, '2026-10-12');

    // Duplicate daily session on same date rejected by idx_att_session_unique
    await assert.rejects(
      () =>
        AttendanceSession.create({
          instituteId: w.A._id,
          branchId: w.a1._id,
          batchId: batch._id,
          attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
          dateKey: '2026-10-12',
          timetableEntryId: null,
          records: [{ studentId: st._id, status: 'present' }],
          createdBy: w.ownerA._id,
        }),
      (err) => err && err.code === 11000
    );

    // Distinct timetable slot on same batch/date succeeds
    const slotSession = await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
      dateKey: '2026-10-12',
      timetableEntryId: tt._id,
      records: [{ studentId: st._id, status: 'late' }],
      createdBy: w.ownerA._id,
    });
    assert.ok(slotSession._id);

    // Archive daily -> allows re-creation of daily session on the same date
    await AttendanceSession.updateOne(
      { _id: daily._id },
      { $set: { archivedAt: new Date(), deletedBy: w.ownerA._id } }
    ).byTenant(w.A._id);

    const recreated = await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
      dateKey: '2026-10-12',
      timetableEntryId: null,
      records: [{ studentId: st._id, status: 'absent' }],
      createdBy: w.ownerA._id,
    });
    assert.ok(recreated._id);
  });

  test('tenantScope rejects unscoped queries/aggregations and AttendanceEvent refuses updates/deletes', async () => {
    const st = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'ATT-INT-2' });
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Chem A1',
      batchCode: 'CHM-A1',
      students: [{ studentId: st._id }],
      createdBy: w.ownerA._id,
    });
    const session = await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      attendanceDate: new Date('2026-10-12T00:00:00.000Z'),
      dateKey: '2026-10-12',
      records: [{ studentId: st._id, status: 'present' }],
      createdBy: w.ownerA._id,
    });

    await assert.rejects(() => AttendanceSession.find({}), { name: 'TenantScopeError' });
    await assert.rejects(() => AttendanceSession.aggregate([{ $match: {} }]), { name: 'TenantScopeError' });
    await assert.rejects(() => AttendanceEvent.find({}), { name: 'TenantScopeError' });

    const ev = await AttendanceEvent.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      sessionId: session._id,
      batchId: batch._id,
      dateKey: '2026-10-12',
      type: 'SESSION_CREATED',
      actorId: w.ownerA._id,
      actorRole: 'INSTITUTE_ADMIN',
      changedCount: 1,
    });

    await assert.rejects(
      () => AttendanceEvent.updateOne({ _id: ev._id }, { $set: { reason: 'Tampered' } }).byTenant(w.A._id),
      /append-only/i
    );
    await assert.rejects(
      () => AttendanceEvent.deleteOne({ _id: ev._id }).byTenant(w.A._id),
      /append-only/i
    );
  });
});
