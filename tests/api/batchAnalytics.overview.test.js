// tests/api/batchAnalytics.overview.test.js
// Module 35 Sprint 3 — Batch Access Scope, Overview Aggregation & Anonymized Platform Summary.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const Batch = src('models/Batch');
const Quiz = src('models/Quiz');
const Result = src('models/Result');
const Student = src('models/Student');
const Tutor = src('models/Tutor');
const User = src('models/User');
const { loadAccessContext, buildAccessContext } = src('authorization/accessContext');
const accessSvc = src('services/analytics/batchAnalyticsAccess.service');
const overviewSvc = src('services/analytics/batchOverviewAnalytics.service');

let w;
let stu1;
let stu2;
let tutorDoc;
let batch1;
let emptyBatch;
let otherBranchBatch;
let ownerAccess;
let branchAdminAccess;
let tutorAccess;
let studentAccess;
let superAdminAccess;

describe('Module 35 Sprint 3 — Batch Access Control & Overview Aggregation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      Batch,
      Quiz,
      Result,
      Student,
      Tutor,
      User
    );
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stu1 = await f.createStudent(w.A._id, w.a1._id, {
      firstName: 'Aarav',
      lastName: 'Verma',
      admissionNumber: 'ADM-3501',
      status: 'active',
    });
    stu2 = await f.createStudent(w.A._id, w.a1._id, {
      firstName: 'Diya',
      lastName: 'Kapoor',
      admissionNumber: 'ADM-3502',
      status: 'inactive',
    });

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu1._id } });

    tutorDoc = await Tutor.create({
      instituteId: w.A._id,
      branchIds: [w.a1._id],
      linkedUserId: w.tutorA1._id,
      tutorCode: 'TUT-3501',
      firstName: 'Coach',
      lastName: 'Rao',
      email: 'coach.rao@test.local',
      phone: '9999900011',
      status: 'active',
    });

    batch1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Alpha 2026',
      batchCode: 'JEE-A26',
      capacity: 40,
      students: [{ studentId: stu1._id }, { studentId: stu2._id }],
      tutors: [{ tutorId: tutorDoc._id }],
      status: 'active',
    });

    emptyBatch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Empty Foundation',
      batchCode: 'EMP-01',
      capacity: 25,
      students: [],
      tutors: [],
      status: 'active',
    });

    otherBranchBatch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Branch A2 Batch',
      batchCode: 'BA2-01',
      capacity: 30,
      students: [],
      tutors: [],
      status: 'active',
    });

    ownerAccess = await loadAccessContext(w.ownerA, w.A._id);
    branchAdminAccess = await loadAccessContext(w.adminA1, w.A._id);
    tutorAccess = await loadAccessContext(w.tutorA1, w.A._id);
    studentAccess = await loadAccessContext(w.studentA1, w.A._id);
    superAdminAccess = buildAccessContext({ user: w.superAdmin, instituteId: null, memberships: [] });
  });

  it('guards empty batch with null denominators and blocks non-staff / unassigned access', async () => {
    await assert.rejects(
      () => accessSvc.resolveBatchTarget({ access: studentAccess, requestedBatchId: batch1._id }),
      (err) => err.statusCode === 403
    );
    await assert.rejects(
      () => accessSvc.resolveBatchTarget({ access: superAdminAccess, requestedBatchId: batch1._id }),
      (err) => err.statusCode === 403
    );
    await assert.rejects(
      () => accessSvc.resolveBatchTarget({ access: branchAdminAccess, requestedBatchId: otherBranchBatch._id }),
      (err) => err.statusCode === 404
    );
    await assert.rejects(
      () => accessSvc.resolveBatchTarget({ access: tutorAccess, requestedBatchId: emptyBatch._id }),
      (err) => err.statusCode === 404
    );

    const target = await accessSvc.resolveBatchTarget({
      access: ownerAccess,
      requestedBatchId: emptyBatch._id,
    });
    const res = await overviewSvc.getBatchOverviewMetrics({
      instituteId: target.instituteId,
      batch: target.batch,
      enrolledStudentIds: target.enrolledStudentIds,
    });

    assert.equal(res.overview.totalEnrolledStudents, 0);
    assert.equal(res.overview.activeStudentsCount, 0);
    assert.equal(res.overview.batchCompletionRate, null);
    assert.equal(res.overview.batchAverageScorePercentage, null);
    assert.equal(res.overview.batchPassRatePercentage, null);
    assert.equal(res.overview.sufficientData, false);
  });

  it('computes overview KPIs separating official vs provisional results and lists scoped batches by role', async () => {
    const assessment = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch1._id],
      title: 'Physics Midterm 1',
      assessmentType: 'mock_exam',
      durationMinutes: 60,
      totalMarks: 100,
      passingMarks: 40,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch1._id],
      title: 'Kinematics Quick Quiz',
      quizType: 'batch',
      isSelfPractice: false,
      totalMarks: 20,
      passingMarks: 10,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    // Self-practice quiz should NOT inflate batch official quiz count
    await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch1._id],
      title: 'Student Self Drill',
      quizType: 'self_practice',
      isSelfPractice: true,
      ownerStudentId: stu1._id,
      totalMarks: 10,
      status: 'published',
      createdBy: w.studentA1._id,
    });

    const attempt = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessment._id,
      studentId: stu1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'seed-3501',
      totalQuestions: 1,
      status: 'submitted',
      expiresAt: new Date(Date.now() + 3600_000),
      submittedAt: new Date(),
      assessmentSnapshot: {
        title: assessment.title,
        assessmentType: assessment.assessmentType,
        durationMinutes: 60,
        totalMarks: 100,
        passingMarks: 40,
        questionCount: 1,
      },
    });

    await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessment._id,
      attemptId: attempt._id,
      studentId: stu1._id,
      maximumMarks: 100,
      totalQuestions: 1,
      pendingManualCount: 1,
      evaluationStatus: 'pending_manual_review',
    });

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch1._id,
        studentId: stu1._id,
        assessmentId: assessment._id,
        sourceType: 'assessment',
        sourceKey: 'res-3501-1',
        title: 'Physics Midterm 1',
        obtainedMarks: 80,
        maximumMarks: 100,
        percentage: 80,
        passed: true,
        status: 'published',
        isProvisional: false,
        publishedAt: new Date(),
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch1._id,
        studentId: stu2._id,
        assessmentId: assessment._id,
        sourceType: 'assessment',
        sourceKey: 'res-3501-2',
        title: 'Physics Midterm 1 Draft',
        obtainedMarks: 50,
        maximumMarks: 100,
        percentage: 50,
        passed: true,
        status: 'draft',
        isProvisional: true,
        createdBy: w.ownerA._id,
      },
    ]);

    const tutorTarget = await accessSvc.resolveBatchTarget({
      access: tutorAccess,
      requestedBatchId: batch1._id,
    });
    const result = await overviewSvc.getBatchOverviewMetrics({
      instituteId: tutorTarget.instituteId,
      batch: tutorTarget.batch,
      enrolledStudentIds: tutorTarget.enrolledStudentIds,
    });

    assert.equal(result.overview.totalEnrolledStudents, 2);
    assert.equal(result.overview.activeStudentsCount, 1);
    assert.equal(result.overview.participatingStudentsCount, 1);
    assert.equal(result.overview.batchCompletionRate, 50);
    assert.equal(result.overview.assessmentsConductedCount, 1);
    assert.equal(result.overview.officialQuizzesConductedCount, 1);
    assert.equal(result.overview.officialResultsCount, 1);
    assert.equal(result.overview.provisionalResultsCount, 1);
    assert.equal(result.overview.batchAverageScorePercentage, 80);
    assert.equal(result.overview.batchPassRatePercentage, 100);
    assert.equal(result.overview.pendingManualEvaluationsCount, 1);
    assert.equal(result.overview.sufficientData, true);
    assert.ok(result.recentActivity.length >= 3);

    // Verify role-scoped batch listing
    const ownerList = await accessSvc.listScopedBatchesForAnalytics({ access: ownerAccess });
    const branchList = await accessSvc.listScopedBatchesForAnalytics({ access: branchAdminAccess });
    const tutorList = await accessSvc.listScopedBatchesForAnalytics({ access: tutorAccess });
    assert.equal(ownerList.total, 3);
    assert.equal(branchList.total, 2);
    assert.equal(tutorList.total, 1);
    assert.equal(tutorList.items[0].batchId, String(batch1._id));

    // Verify Super Admin anonymized platform summary exposes zero institute/student PII
    const platform = await overviewSvc.getPlatformBatchAnalyticsSummary({ access: superAdminAccess });
    assert.equal(platform.scope, 'platform_anonymized');
    assert.equal(platform.totalInstitutesWithBatches, 1);
    assert.equal(platform.activeBatches, 3);
    assert.equal(platform.totalEnrolledStudentSlots, 2);
    assert.equal(platform.totalOfficialResults, 1);
    assert.equal(platform.globalAverageScorePercentage, 80);
    assert.equal('students' in platform, false);
    assert.equal('institutes' in platform, false);
  });
});
