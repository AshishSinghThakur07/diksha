// tests/api/batchAnalytics.assessments.test.js
// Module 35 Sprint 6 — Assessment-Wise Participation, Manual Pending Counts & Subject-Wise Comparison.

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
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const Student = src('models/Student');
const Subject = src('models/Subject');
const svc = src('services/analytics/batchAssessmentAnalytics.service');

let w;
let stu1;
let stu2;
let physSubj;
let chemSubj;
let batch;

describe('Module 35 Sprint 6 — Batch Assessment & Subject Comparisons', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      Batch,
      Quiz,
      QuizAttempt,
      Result,
      Student,
      Subject
    );
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    stu1 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'S6-1' });
    stu2 = await f.createStudent(w.A._id, w.a1._id, { admissionNumber: 'S6-2' });

    physSubj = await Subject.create({
      instituteId: w.A._id,
      name: 'Physics',
      subjectCode: 'PHY-101',
      status: 'active',
    });
    chemSubj = await Subject.create({
      instituteId: w.A._id,
      name: 'Chemistry',
      subjectCode: 'CHM-101',
      status: 'active',
    });

    batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Sprint 6 Batch',
      batchCode: 'S6-B1',
      students: [{ studentId: stu1._id }, { studentId: stu2._id }],
      status: 'active',
    });
  });

  it('aggregates assessment participation, pending manual review counts, quiz scores, and subject comparison', async () => {
    const a1 = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchIds: [batch._id],
      subjectId: physSubj._id,
      title: 'Electrostatics Exam',
      assessmentType: 'class_test',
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
      subjectId: chemSubj._id,
      title: 'Chemical Bonding Quiz',
      quizType: 'batch',
      isSelfPractice: false,
      totalMarks: 50,
      passingMarks: 20,
      status: 'published',
      createdBy: w.ownerA._id,
    });

    const att1 = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: a1._id,
      studentId: stu1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 's6-seed-1',
      totalQuestions: 2,
      status: 'submitted',
      expiresAt: new Date(Date.now() + 3600_000),
      submittedAt: new Date(),
      assessmentSnapshot: {
        title: a1.title,
        assessmentType: a1.assessmentType,
        durationMinutes: 45,
        totalMarks: 100,
        passingMarks: 40,
        questionCount: 2,
      },
    });

    await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: a1._id,
      attemptId: att1._id,
      studentId: stu1._id,
      maximumMarks: 100,
      totalQuestions: 2,
      pendingManualCount: 1,
      evaluationStatus: 'pending_manual_review',
    });

    await QuizAttempt.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        quizId: q1._id,
        studentId: stu1._id,
        startedByUserId: w.studentA1._id,
        attemptNumber: 1,
        attemptSeed: 's6-q-1',
        totalQuestions: 5,
        status: 'submitted',
        expiresAt: new Date(Date.now() + 3600_000),
        quizSnapshot: { title: q1.title, quizType: q1.quizType, totalMarks: 50 },
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        quizId: q1._id,
        studentId: stu2._id,
        startedByUserId: w.studentA1._id,
        attemptNumber: 1,
        attemptSeed: 's6-q-2',
        totalQuestions: 5,
        status: 'auto_submitted',
        expiresAt: new Date(Date.now() + 3600_000),
        quizSnapshot: { title: q1.title, quizType: q1.quizType, totalMarks: 50 },
      },
    ]);

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        assessmentId: a1._id,
        subjectId: physSubj._id,
        sourceType: 'assessment',
        sourceKey: 's6-r1',
        title: a1.title,
        obtainedMarks: 90,
        maximumMarks: 100,
        percentage: 90,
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
        assessmentId: a1._id,
        subjectId: physSubj._id,
        sourceType: 'assessment',
        sourceKey: 's6-r2',
        title: a1.title,
        obtainedMarks: 50,
        maximumMarks: 100,
        percentage: 50,
        passed: true,
        status: 'draft',
        isProvisional: true,
        createdBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        batchId: batch._id,
        studentId: stu1._id,
        quizId: q1._id,
        subjectId: chemSubj._id,
        sourceType: 'quiz',
        sourceKey: 's6-r3',
        title: q1.title,
        obtainedMarks: 30,
        maximumMarks: 50,
        percentage: 60,
        passed: true,
        status: 'published',
        isProvisional: false,
        createdBy: w.ownerA._id,
      },
    ]);

    const res = await svc.getBatchAssessmentAndSubjectMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id],
    });

    assert.equal(res.assessmentComparison.length, 2);
    const examRow = res.assessmentComparison.find((x) => x.sourceType === 'assessment');
    const quizRow = res.assessmentComparison.find((x) => x.sourceType === 'quiz');

    assert.equal(examRow.submittedCount, 1);
    assert.equal(examRow.participationRate, 50);
    assert.equal(examRow.pendingManualCount, 1);
    assert.equal(examRow.officialResultCount, 1);
    assert.equal(examRow.provisionalResultCount, 1);
    assert.equal(examRow.averagePercentage, 90);

    assert.equal(quizRow.submittedCount, 2);
    assert.equal(quizRow.participationRate, 100);
    assert.equal(quizRow.officialResultCount, 1);
    assert.equal(quizRow.averagePercentage, 60);

    assert.equal(res.subjectComparison.length, 2);
    assert.equal(res.subjectComparison[0].subjectName, 'Physics');
    assert.equal(res.subjectComparison[0].averagePercentage, 90);
    assert.equal(res.subjectComparison[1].subjectName, 'Chemistry');
    assert.equal(res.subjectComparison[1].averagePercentage, 60);

    // Subject filter narrows comparison strictly
    const filtered = await svc.getBatchAssessmentAndSubjectMetrics({
      instituteId: w.A._id,
      batchId: batch._id,
      enrolledStudentIds: [stu1._id, stu2._id],
      filters: { subjectId: String(chemSubj._id) },
    });
    assert.equal(filtered.assessmentComparison.length, 1);
    assert.equal(filtered.subjectComparison.length, 1);
    assert.equal(filtered.subjectComparison[0].subjectName, 'Chemistry');
  });
});
