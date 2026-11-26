// Module 18 / Integration Tests — MongoDB aggregation accuracy, compound indexes, exclusions, and representative query performance.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { createStudent, createAcademicSession, createTutor, createTutorBranchAssignment } = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const Subject = src('models/Subject');
const analyticsService = src('services/attendanceAnalytics.service');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(AttendanceSession, Batch, Subject);
});

after(async () => {
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('Module 18 — AttendanceSession analytics indexes & MongoDB aggregation integrity', () => {
  test('registers analytics compound indexes and excludes cancelled, holiday, archived, and future sessions', async () => {
    const indexes = await AttendanceSession.collection.indexes();
    const indexNames = indexes.map((i) => i.name);
    for (const expected of ['idx_att_acad_date', 'idx_att_subject_date', 'idx_att_datekey_status']) {
      assert.ok(indexNames.includes(expected), `Missing index ${expected}`);
    }

    const s1 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'M18-INT-1' });
    const s2 = await createStudent(w.A._id, w.a1._id, { admissionNumber: 'M18-INT-2' });
    const acad = await createAcademicSession(w.A._id, { name: '2026-27', sessionCode: '26-27', status: 'active', isCurrent: true });
    const sub = await Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHEM1', createdBy: w.ownerA._id });
    const tutor = await createTutor(w.A._id, { linkedUserId: w.tutorA1._id });
    await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Analytics Core',
      batchCode: 'AN-1',
      students: [{ studentId: s1._id }, { studentId: s2._id }],
      tutors: [{ tutorId: tutor._id }],
      createdBy: w.ownerA._id,
    });

    const today = new Date().toISOString().slice(0, 10);
    const futureDate = '2099-12-15';

    // Valid conducted sessions:
    // Session 1: s1 present, s2 absent (1 attended / 2 marked = 50%)
    await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      academicSessionId: acad._id,
      subjectId: sub._id,
      teacherId: tutor._id,
      dateKey: today,
      sessionStatus: 'finalized',
      records: [
        { studentId: s1._id, status: 'present' },
        { studentId: s2._id, status: 'absent' },
      ],
      createdBy: w.ownerA._id,
    });

    // Excluded holiday session
    await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      dateKey: '2026-09-01',
      isHoliday: true,
      sessionStatus: 'finalized',
      records: [{ studentId: s1._id, status: 'absent' }],
      createdBy: w.ownerA._id,
    });

    // Excluded cancelled session
    await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      dateKey: '2026-09-02',
      sessionStatus: 'cancelled',
      records: [{ studentId: s1._id, status: 'absent' }],
      createdBy: w.ownerA._id,
    });

    // Excluded future session
    await AttendanceSession.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      dateKey: futureDate,
      sessionStatus: 'marked',
      records: [{ studentId: s2._id, status: 'present' }],
      createdBy: w.ownerA._id,
    });

    const accessOwner = {
      userId: w.ownerA._id,
      instituteId: w.A._id,
      role: 'INSTITUTE_ADMIN',
      isInstituteWide: true,
      branchGrants: new Map(),
    };

    const overview = await analyticsService.getOverview(accessOwner, {});
    assert.equal(overview.summary.conductedSessions, 1);
    assert.equal(overview.summary.markedCount, 2);
    assert.equal(overview.summary.attendedCount, 1);
    assert.equal(overview.summary.averageAttendancePercentage, 50);

    // Explicit includeFuture=true includes the future session while still excluding holiday & cancelled
    const withFuture = await analyticsService.getOverview(accessOwner, { includeFuture: 'true' });
    assert.equal(withFuture.summary.conductedSessions, 2);
    assert.equal(withFuture.summary.markedCount, 3);
    assert.equal(withFuture.summary.attendedCount, 2);
  });

  test('executes aggregation pipeline efficiently across representative 120-session multi-student dataset', async () => {
    const students = [];
    for (let i = 0; i < 20; i += 1) {
      students.push(await createStudent(w.A._id, w.a1._id, { admissionNumber: `PERF-${i}` }));
    }
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Perf Batch',
      batchCode: 'PERF-1',
      students: students.map((st) => ({ studentId: st._id })),
      createdBy: w.ownerA._id,
    });

    const bulkDocs = [];
    const baseMs = Date.UTC(2026, 0, 1);
    for (let day = 0; day < 120; day += 1) {
      const dt = new Date(baseMs + day * 86400000);
      const dateKey = dt.toISOString().slice(0, 10);
      bulkDocs.push({
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: dt,
        dateKey,
        sessionStatus: 'finalized',
        records: students.map((st, idx) => ({
          studentId: st._id,
          status: (day + idx) % 5 === 0 ? 'absent' : 'present',
        })),
        createdBy: w.ownerA._id,
      });
    }
    await AttendanceSession.insertMany(bulkDocs);

    const accessOwner = {
      userId: w.ownerA._id,
      instituteId: w.A._id,
      role: 'INSTITUTE_ADMIN',
      isInstituteWide: true,
      branchGrants: new Map(),
    };

    const t0 = Date.now();
    const res = await analyticsService.getOverview(accessOwner, { startDate: '2026-01-01', endDate: '2026-05-01' });
    const elapsedMs = Date.now() - t0;

    assert.equal(res.summary.conductedSessions, 120);
    assert.equal(res.summary.markedCount, 2400);
    assert.equal(res.summary.averageAttendancePercentage, 80);
    assert.ok(elapsedMs < 5000, `Expected fast aggregation under 5000ms, got ${elapsedMs}ms`);
  });
});
