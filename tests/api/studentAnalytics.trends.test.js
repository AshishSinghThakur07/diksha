// tests/api/studentAnalytics.trends.test.js
// Module 34 Sprint 05 — Score Trends, Minimum Observation Progress Guards & Attendance Correlation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const Result = src('models/Result');
const Student = src('models/Student');
const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const trendSvc = src('services/analytics/studentTrendAnalytics.service');

let w;
let stuAccess;
let stuA1;
let batchA;

describe('Module 34 Sprint 05 — Score Trends, Improvement Delta & Attendance Correlation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AttendanceSession, Batch, Result, Student, User);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stuA1 = await f.createStudent(w.A._id, w.a1._id, {
      firstName: 'Nikhil',
      lastName: 'Roy',
      admissionNumber: 'ADM-3405',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });
    stuAccess = await loadAccessContext(w.studentA1, w.A._id);

    batchA = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Trend Batch',
      batchCode: 'TR-3405',
      students: [{ studentId: stuA1._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });
  });

  it('guards improvement delta on <2 results and computes trend + attendance correlation when data is sufficient', async () => {
    await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      studentId: stuA1._id,
      sourceType: 'assessment',
      sourceKey: 'tr1',
      title: 'Test 1',
      obtainedMarks: 60,
      maximumMarks: 100,
      percentage: 60,
      passed: true,
      status: 'published',
      publishedAt: new Date('2026-10-01T10:00:00Z'),
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });

    const onePoint = await trendSvc.getScoreTrendsAndProgress({
      access: stuAccess,
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
    });
    assert.equal(onePoint.series.length, 1);
    assert.equal(onePoint.progress.sufficientData, false);
    assert.equal(onePoint.progress.trendDirection, 'insufficient_data');
    assert.equal(onePoint.progress.improvementDelta, null);
    assert.equal(onePoint.attendanceCorrelation.available, false);

    // Add 3 more published tests showing clear upward progression: 60, 70 | 85, 95
    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        sourceType: 'assessment',
        sourceKey: 'tr2',
        title: 'Test 2',
        obtainedMarks: 70,
        maximumMarks: 100,
        percentage: 70,
        passed: true,
        status: 'published',
        publishedAt: new Date('2026-10-15T10:00:00Z'),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        sourceType: 'quiz',
        sourceKey: 'tr3',
        title: 'Quiz 3',
        obtainedMarks: 85,
        maximumMarks: 100,
        percentage: 85,
        passed: true,
        status: 'published',
        publishedAt: new Date('2026-11-01T10:00:00Z'),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        sourceType: 'assessment',
        sourceKey: 'tr4',
        title: 'Test 4',
        obtainedMarks: 95,
        maximumMarks: 100,
        percentage: 95,
        passed: true,
        status: 'published',
        publishedAt: new Date('2026-11-15T10:00:00Z'),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    // Add 3 attendance sessions (2 present, 1 absent -> 66.67%)
    await AttendanceSession.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batchA._id,
        attendanceDate: new Date('2026-11-01T00:00:00Z'),
        dateKey: '2026-11-01',
        records: [{ studentId: stuA1._id, status: 'present' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batchA._id,
        attendanceDate: new Date('2026-11-02T00:00:00Z'),
        dateKey: '2026-11-02',
        records: [{ studentId: stuA1._id, status: 'present' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batchA._id,
        attendanceDate: new Date('2026-11-03T00:00:00Z'),
        dateKey: '2026-11-03',
        records: [{ studentId: stuA1._id, status: 'absent' }],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    const multi = await trendSvc.getScoreTrendsAndProgress({
      access: stuAccess,
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
    });
    assert.equal(multi.series.length, 4);
    assert.equal(multi.progress.sufficientData, true);
    assert.equal(multi.progress.earlierAveragePercentage, 65); // (60+70)/2
    assert.equal(multi.progress.recentAveragePercentage, 90);  // (85+95)/2
    assert.equal(multi.progress.improvementDelta, 25);
    assert.equal(multi.progress.latestDelta, 10);
    assert.equal(multi.progress.trendDirection, 'improving');
    assert.equal(multi.attendanceCorrelation.available, true);
    assert.equal(multi.attendanceCorrelation.totalSessions, 3);
    assert.equal(multi.attendanceCorrelation.attendancePercentage, 66.67);
  });
});
