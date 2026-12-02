// tests/api/studentAnalytics.overview.test.js
// Module 34 Sprint 03 — Core Student Performance Aggregation, Tier Separation & Zero-Denominator Guards.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const Batch = src('models/Batch');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const Student = src('models/Student');
const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const accessSvc = src('services/analytics/studentAnalyticsAccess.service');
const analyticsSvc = src('services/analytics/studentAnalytics.service');

let w;
let stuA1;
let stuAccess;
let ownerAccess;

describe('Module 34 Sprint 03 — Core Student Performance Aggregation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, AssessmentAttempt, Batch, Quiz, QuizAttempt, Result, Student, User);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stuA1 = await f.createStudent(w.A._id, w.a1._id, {
      firstName: 'Isha',
      lastName: 'Sen',
      admissionNumber: 'ADM-3403',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } });

    stuAccess = await loadAccessContext(w.studentA1, w.A._id);
    ownerAccess = await loadAccessContext(w.ownerA, w.A._id);
  });

  it('returns guarded null metrics when student has zero results or attempts', async () => {
    const target = await accessSvc.resolveAnalyticsTarget({ access: stuAccess, mode: 'self' });
    const overview = await analyticsSvc.getStudentPerformanceOverview({
      instituteId: target.instituteId,
      studentId: target.student._id,
      isStaff: false,
    });

    assert.equal(overview.officialOverview.completedResultsCount, 0);
    assert.equal(overview.officialOverview.averagePercentage, null);
    assert.equal(overview.officialOverview.passRate, null);
    assert.equal(overview.completionOverview.completionRate, null);
    assert.equal(overview.practiceOverview.averagePercentage, null);
  });

  it('strictly separates published results from finalized-unpublished, provisional, practice, and pending work', async () => {
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Batch 3403',
      batchCode: 'B-3403',
      students: [{ studentId: stuA1._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    const aDone = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch._id],
      title: 'Exam 1',
      totalMarks: 100,
      status: 'closed',
      createdBy: w.ownerA._id,
    });
    const aPending = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch._id],
      title: 'Exam 2 Pending',
      totalMarks: 50,
      status: 'active',
      createdBy: w.ownerA._id,
    });
    assert.ok(aPending._id);

    await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: aDone._id,
      studentId: stuA1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 's3403',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 1,
      assessmentSnapshot: {
        title: aDone.title,
        assessmentType: 'class_test',
        durationMinutes: 60,
        totalMarks: 100,
        passingMarks: 40,
        questionCount: 1,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        assessmentId: aDone._id,
        sourceType: 'assessment',
        sourceKey: `a:${aDone._id}:pub`,
        title: 'Published Result',
        obtainedMarks: 80,
        maximumMarks: 100,
        percentage: 80,
        passed: true,
        isProvisional: false,
        status: 'published',
        publishedAt: new Date(),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        assessmentId: aPending._id,
        sourceType: 'assessment',
        sourceKey: `a:${aPending._id}:prov`,
        title: 'Provisional Result',
        obtainedMarks: 10,
        maximumMarks: 50,
        percentage: 20,
        passed: false,
        isProvisional: true,
        status: 'published',
        publishedAt: new Date(),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: stuA1._id,
        assessmentId: (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Result fixture 1', createdBy: w.ownerA._id }))._id,
        sourceType: 'assessment',
        sourceKey: `a:unpub:final`,
        title: 'Finalized Not Published',
        obtainedMarks: 95,
        maximumMarks: 100,
        percentage: 95,
        passed: true,
        isProvisional: false,
        status: 'finalized',
        finalizedAt: new Date(),
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    const practiceQuiz = await Quiz.create({
      instituteId: w.A._id,
      title: 'Self Practice',
      quizType: 'self_practice',
      visibility: 'self_only',
      isSelfPractice: true,
      ownerStudentId: stuA1._id,
      totalMarks: 10,
      status: 'active',
      createdBy: w.studentA1._id,
    });
    await QuizAttempt.create({
      instituteId: w.A._id,
      quizId: practiceQuiz._id,
      studentId: stuA1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'p1',
      isSelfPractice: true,
      totalQuestions: 2,
      status: 'submitted',
      quizSnapshot: { title: practiceQuiz.title, quizType: 'self_practice', totalMarks: 10 },
      scoreSummary: { awardedMarks: 10, maximumMarks: 10, percentage: 100, passed: true },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    // Student sees ONLY published non-provisional in officialOverview (80%), provisional separated (20%), practice separated (100%)
    const stuView = await analyticsSvc.getStudentPerformanceOverview({
      instituteId: w.A._id,
      studentId: stuA1._id,
      isStaff: false,
    });
    assert.equal(stuView.officialOverview.completedResultsCount, 1);
    assert.equal(stuView.officialOverview.averagePercentage, 80);
    assert.equal(stuView.provisionalOverview.provisionalResultsCount, 1);
    assert.equal(stuView.provisionalOverview.averagePercentage, 20);
    assert.equal(stuView.practiceOverview.practiceAttemptsCount, 1);
    assert.equal(stuView.practiceOverview.averagePercentage, 100);
    assert.equal(stuView.completionOverview.assignedAssessmentsCount, 2);
    assert.equal(stuView.completionOverview.completedAssessmentsCount, 1);
    assert.equal(stuView.completionOverview.pendingAssessmentsCount, 1);
    assert.equal(stuView.completionOverview.completionRate, 50);

    // Staff sees finalized + published (80 & 95 -> 87.5%)
    const staffTarget = await accessSvc.resolveAnalyticsTarget({
      access: ownerAccess,
      mode: 'staff',
      requestedStudentId: stuA1._id,
    });
    const staffView = await analyticsSvc.getStudentPerformanceOverview({
      instituteId: staffTarget.instituteId,
      studentId: staffTarget.student._id,
      isStaff: true,
    });
    assert.equal(staffView.officialOverview.completedResultsCount, 2);
    assert.equal(staffView.officialOverview.averagePercentage, 87.5);
  });
});
