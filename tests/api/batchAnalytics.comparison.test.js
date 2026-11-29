// tests/api/batchAnalytics.comparison.test.js
// Module 35 Sprint 7 — Paginated Student Comparison, Top Performers & Non-Punitive Insights.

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
const attendanceSvc = src('services/analytics/batchAttendanceAnalytics.service');
const comparisonSvc = src('services/analytics/batchComparisonAnalytics.service');

let w;
let stu1;
let stu2;
let stu3;
let batch;

describe('Module 35 Sprint 7 — Batch Student Comparison & Follow-up Insights', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AttendanceSession, Batch, Result, Student);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stu1 = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Ananya', lastName: 'Rao', admissionNumber: 'S7-01' });
    stu2 = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Rohan', lastName: 'Das', admissionNumber: 'S7-02' });
    stu3 = await f.createStudent(w.A._id, w.a1._id, { firstName: 'Meera', lastName: 'Jain', admissionNumber: 'S7-03' });

    batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Sprint 7 Batch',
      batchCode: 'S7-B1',
      students: [{ studentId: stu1._id }, { studentId: stu2._id }, { studentId: stu3._id }],
      status: 'active',
    });
  });

  it('paginates roster, highlights top performers with >=2 results, flags support watchlist & generates non-punitive insights', async () => {
    await AttendanceSession.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-09-10T00:00:00.000Z'),
        dateKey: '2026-09-10',
        sessionStatus: 'finalized',
        records: [
          { studentId: stu1._id, status: 'present' },
          { studentId: stu2._id, status: 'absent' },
          { studentId: stu3._id, status: 'present' },
        ],
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        attendanceDate: new Date('2026-09-11T00:00:00.000Z'),
        dateKey: '2026-09-11',
        sessionStatus: 'finalized',
        records: [
          { studentId: stu1._id, status: 'present' },
          { studentId: stu2._id, status: 'absent' },
          { studentId: stu3._id, status: 'present' },
        ],
        createdBy: w.ownerA._id,
      },
    ]);

    // stu1: 2 tests -> avg 90 (top performer)
    // stu2: 2 tests -> avg 30 + 0% attendance (both flags)
    // stu3: 0 tests + 100% attendance (no_evaluations_yet)
    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        sourceType: 'assessment',
        sourceKey: 's7-1',
        title: 'Test 1',
        obtainedMarks: 88,
        maximumMarks: 100,
        percentage: 88,
        passed: true,
        status: 'published',
        isProvisional: false,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        sourceType: 'assessment',
        sourceKey: 's7-2',
        title: 'Test 2',
        obtainedMarks: 92,
        maximumMarks: 100,
        percentage: 92,
        passed: true,
        status: 'published',
        isProvisional: false,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu2._id,
        sourceType: 'assessment',
        sourceKey: 's7-3',
        title: 'Test 1',
        obtainedMarks: 25,
        maximumMarks: 100,
        percentage: 25,
        passed: false,
        status: 'published',
        isProvisional: false,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu2._id,
        sourceType: 'assessment',
        sourceKey: 's7-4',
        title: 'Test 2',
        obtainedMarks: 35,
        maximumMarks: 100,
        percentage: 35,
        passed: false,
        status: 'published',
        isProvisional: false,
        createdBy: w.ownerA._id,
      },
    ]);

    const enrolled = [stu1._id, stu2._id, stu3._id];
    const att = await attendanceSvc.getBatchAttendanceMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: enrolled,
    });

    const page1 = await comparisonSvc.getBatchStudentComparisonAndInsights({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: enrolled,
      filters: { page: 1, limit: 2, sortBy: 'averagePercentage', sortDir: 'desc', attendanceThreshold: 75, supportThreshold: 40 },
      studentAttendanceMap: att.studentAttendanceMap,
      attendanceSummary: att.attendanceSummary,
      overview: { pendingManualEvaluationsCount: 2 },
      academicSummary: { sufficientData: true, sufficientTrendHistory: true, improvementDelta: 6.5 },
    });

    assert.equal(page1.studentComparison.pagination.totalItems, 3);
    assert.equal(page1.studentComparison.pagination.totalPages, 2);
    assert.equal(page1.studentComparison.items.length, 2);
    assert.equal(page1.studentComparison.items[0].studentName, 'Ananya Rao');
    assert.equal(page1.studentComparison.items[0].averagePercentage, 90);
    assert.equal(page1.studentComparison.items[0].isTopPerformer, true);

    assert.equal(page1.topPerformers.length, 1);
    assert.equal(page1.supportWatchlist.length, 1);
    assert.deepEqual(page1.supportWatchlist[0].flags.sort(), ['low_attendance', 'needs_academic_support']);

    const insightCodes = page1.batchInsights.map((i) => i.code);
    assert.ok(insightCodes.includes('positive_score_trend'));
    assert.ok(insightCodes.includes('pending_manual_review'));
    assert.ok(insightCodes.includes('attendance_follow_up'));
    assert.ok(insightCodes.includes('academic_support_group'));

    // Page 2 shows Meera (null average sorted cleanly at the end!)
    const page2 = await comparisonSvc.getBatchStudentComparisonAndInsights({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: enrolled,
      filters: { page: 2, limit: 2, sortBy: 'averagePercentage', sortDir: 'desc' },
      studentAttendanceMap: att.studentAttendanceMap,
    });
    assert.equal(page2.studentComparison.items.length, 1);
    assert.equal(page2.studentComparison.items[0].studentName, 'Meera Jain');
    assert.equal(page2.studentComparison.items[0].averagePercentage, null);
    assert.ok(page2.studentComparison.items[0].flags.includes('no_evaluations_yet'));
  });
});
