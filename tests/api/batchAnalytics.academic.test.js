// tests/api/batchAnalytics.academic.test.js
// Module 35 Sprint 4 — Academic Performance Summary, Distribution Buckets & Trend Analytics.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const Batch = src('models/Batch');
const Quiz = src('models/Quiz');
const Result = src('models/Result');
const Student = src('models/Student');
const academicSvc = src('services/analytics/batchAcademicAnalytics.service');

let w;
let stu1;
let stu2;
let stu3;
let stu4;
let batch;

describe('Module 35 Sprint 4 — Batch Academic Performance & Distribution', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, Batch, Quiz, Result, Student);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stu1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'A35-1' });
    stu2 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'A35-2' });
    stu3 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'A35-3' });
    stu4 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'A35-4' });

    batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'NEET Spark',
      batchCode: 'NEET-SP1',
      students: [{ studentId: stu1._id }, { studentId: stu2._id }, { studentId: stu3._id }, { studentId: stu4._id }],
      status: 'active',
    });
  });

  it('guards empty batch academic metrics without NaN or synthetic trend deltas', async () => {
    const empty = await academicSvc.getBatchAcademicMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id, stu3._id, stu4._id],
    });

    assert.equal(empty.academicSummary.officialResultsCount, 0);
    assert.equal(empty.academicSummary.averagePercentage, null);
    assert.equal(empty.academicSummary.medianPercentage, null);
    assert.equal(empty.academicSummary.highestPercentage, null);
    assert.equal(empty.academicSummary.lowestPercentage, null);
    assert.equal(empty.academicSummary.passRatePercentage, null);
    assert.equal(empty.academicSummary.improvementDelta, null);
    assert.equal(empty.academicSummary.sufficientTrendHistory, false);
    assert.equal(empty.scoreDistribution.length, 5);
    assert.equal(empty.scoreDistribution.every((b) => b.count === 0 && b.percentage === 0), true);
    assert.deepEqual(empty.performanceTrend, []);
  });

  it('computes mean, median, extremes, pass rate, 5-bucket histogram and chronological delta across events', async () => {
    const a1 = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch._id],
      title: 'Unit Test 1',
      assessmentType: 'unit_test',
      durationMinutes: 45,
      totalMarks: 100,
      passingMarks: 40,
      status: 'published',
      createdBy: w.ownerA._id,
    });
    const q1 = await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch._id],
      title: 'Organic Quiz 2',
      quizType: 'chapter',
      isSelfPractice: false,
      totalMarks: 50,
      passingMarks: 20,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    const t1 = new Date('2026-09-10T10:00:00.000Z');
    const t2 = new Date('2026-09-20T10:00:00.000Z');

    // Event 1 scores: 30 (fail), 55 (pass) -> avg 42.5
    // Event 2 scores: 70 (pass), 95 (pass) -> avg 82.5
    // Overall sorted: [30, 55, 70, 95] -> mean 62.5, median (55+70)/2 = 62.5, passRate 75%, delta = +40
    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        assessmentId: a1._id,
        sourceType: 'assessment',
        sourceKey: 's4-r1',
        title: 'Unit Test 1',
        obtainedMarks: 30,
        maximumMarks: 100,
        percentage: 30,
        passed: false,
        status: 'published',
        isProvisional: false,
        publishedAt: t1,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu2._id,
        assessmentId: a1._id,
        sourceType: 'assessment',
        sourceKey: 's4-r2',
        title: 'Unit Test 1',
        obtainedMarks: 55,
        maximumMarks: 100,
        percentage: 55,
        passed: true,
        status: 'finalized',
        isProvisional: false,
        finalizedAt: t1,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu3._id,
        quizId: q1._id,
        sourceType: 'quiz',
        sourceKey: 's4-r3',
        title: 'Organic Quiz 2',
        obtainedMarks: 35,
        maximumMarks: 50,
        percentage: 70,
        passed: true,
        status: 'published',
        isProvisional: false,
        publishedAt: t2,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu4._id,
        quizId: q1._id,
        sourceType: 'quiz',
        sourceKey: 's4-r4',
        title: 'Organic Quiz 2',
        obtainedMarks: 47.5,
        maximumMarks: 50,
        percentage: 95,
        passed: true,
        status: 'corrected',
        isProvisional: false,
        publishedAt: t2,
        createdBy: w.ownerA._id,
      },
      // Provisional record must NOT affect official KPIs
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        quizId: q1._id,
        sourceType: 'quiz',
        sourceKey: 's4-r5',
        title: 'Organic Quiz 2 Draft',
        obtainedMarks: 0,
        maximumMarks: 50,
        percentage: 0,
        passed: false,
        status: 'pending_review',
        isProvisional: true,
        createdBy: w.ownerA._id,
      },
    ]);

    const res = await academicSvc.getBatchAcademicMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id, stu3._id, stu4._id],
    });

    assert.equal(res.academicSummary.officialResultsCount, 4);
    assert.equal(res.academicSummary.provisionalResultsCount, 1);
    assert.equal(res.academicSummary.averagePercentage, 62.5);
    assert.equal(res.academicSummary.medianPercentage, 62.5);
    assert.equal(res.academicSummary.highestPercentage, 95);
    assert.equal(res.academicSummary.lowestPercentage, 30);
    assert.equal(res.academicSummary.passCount, 3);
    assert.equal(res.academicSummary.failCount, 1);
    assert.equal(res.academicSummary.passRatePercentage, 75);
    assert.equal(res.academicSummary.improvementDelta, 40);
    assert.equal(res.academicSummary.sufficientTrendHistory, true);

    const byBucket = Object.fromEntries(res.scoreDistribution.map((b) => [b.bucket, b.count]));
    assert.deepEqual(byBucket, {
      '0-39': 1,
      '40-59': 1,
      '60-74': 1,
      '75-89': 0,
      '90-100': 1,
    });

    assert.equal(res.performanceTrend.length, 2);
    assert.equal(res.performanceTrend[0].averagePercentage, 42.5);
    assert.equal(res.performanceTrend[1].averagePercentage, 82.5);
  });
});
