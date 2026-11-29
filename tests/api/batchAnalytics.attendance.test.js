// tests/api/batchAnalytics.attendance.test.js
// Module 35 Sprint 5 — Batch Attendance Integration Reusing Module 17 AttendanceSession Engine.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const Student = src('models/Student');
const attendanceSvc = src('services/analytics/batchAttendanceAnalytics.service');

let w;
let stu1;
let stu2;
let batch;

describe('Module 35 Sprint 5 — Batch Attendance Analytics Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AttendanceSession, Batch, Student);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stu1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'AT-1' });
    stu2 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'AT-2' });

    batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Class 12 Bio',
      batchCode: 'C12-BIO',
      students: [{ studentId: stu1._id }, { studentId: stu2._id }],
      status: 'active',
    });
  });

  it('guards empty attendance sessions cleanly', async () => {
    const res = await attendanceSvc.getBatchAttendanceMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id],
    });

    assert.equal(res.attendanceSummary.sessionCount, 0);
    assert.equal(res.attendanceSummary.batchAttendancePercentage, null);
    assert.equal(res.attendanceSummary.band, 'unmarked');
    assert.equal(res.attendanceSummary.lowAttendanceStudentsCount, 0);
    assert.deepEqual(res.attendanceTrend, []);
  });

  it('aggregates batch attendance percentages, excludes cancelled sessions, tracks trends & low-attendance counts', async () => {
    await AttendanceSession.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-09-01T00:00:00.000Z'),
        dateKey: '2026-09-01',
        sessionStatus: 'finalized',
        records: [
          { studentId: stu1._id, status: 'present' },
          { studentId: stu2._id, status: 'absent' },
        ],
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-09-02T00:00:00.000Z'),
        dateKey: '2026-09-02',
        sessionStatus: 'marked',
        lateCountsAsPresent: true,
        records: [
          { studentId: stu1._id, status: 'late' },
          { studentId: stu2._id, status: 'present' },
        ],
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-09-03T00:00:00.000Z'),
        dateKey: '2026-09-03',
        sessionStatus: 'cancelled',
        records: [
          { studentId: stu1._id, status: 'absent' },
          { studentId: stu2._id, status: 'absent' },
        ],
        createdBy: w.ownerA._id,
      },
    ]);

    // Total marked = 4 (day1: 1/2 = 50%, day2: 2/2 = 100%); batch overall = 3/4 = 75%
    // stu1 = 2/2 = 100%; stu2 = 1/2 = 50% (< 75 threshold -> lowAttendanceStudentsCount = 1)
    const res = await attendanceSvc.getBatchAttendanceMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id],
      filters: { attendanceThreshold: 75 },
    });

    assert.equal(res.attendanceSummary.sessionCount, 2);
    assert.equal(res.attendanceSummary.finalizedSessionCount, 1);
    assert.equal(res.attendanceSummary.markedRecordsCount, 4);
    assert.equal(res.attendanceSummary.attendedCount, 3);
    assert.equal(res.attendanceSummary.batchAttendancePercentage, 75);
    assert.equal(res.attendanceSummary.attendanceDelta, 50);
    assert.equal(res.attendanceSummary.lowAttendanceStudentsCount, 1);
    assert.equal(res.attendanceTrend.length, 2);
    assert.equal(res.attendanceTrend[0].attendancePercentage, 50);
    assert.equal(res.attendanceTrend[1].attendancePercentage, 100);
    assert.equal(res.studentAttendanceMap.get(String(stu2._id)).attendancePercentage, 50);
  });
});
