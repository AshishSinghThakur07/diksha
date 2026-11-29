// tests/api/result.aggregation.test.js
// Module 33 Sprint 03 — Result Aggregation Service Tests (AssessmentEvaluation, QuizAttempt, Term & Pending Evaluation Guards).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const Batch = src('models/Batch');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const aggSvc = src('services/results/resultAggregation.service');

let w;
let ownerAccess;
let stu1;
let stu2;
let subjPhy;
let batchA;
let assessmentDoc;
let quizDoc;

describe('Module 33 Sprint 03 — Result Aggregation & Missing Evaluation Safety', () => {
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
      ResultAuditHistory,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
    ownerAccess = await loadAccessContext(w.ownerA, w.A._id);

    [subjPhy, stu1, stu2] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY33', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-3301',
        firstName: 'Ananya',
        lastName: 'Verma',
        email: 'ananya33@test.local',
        phone: '9876503301',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-3302',
        firstName: 'Kabir',
        lastName: 'Malhotra',
        email: 'kabir33@test.local',
        phone: '9876503302',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    batchA = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Class 12 Science',
      batchCode: 'SCI-12',
      students: [{ studentId: stu1._id }, { studentId: stu2._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    assessmentDoc = await Assessment.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subjPhy._id,
      batchIds: [batchA._id],
      title: 'Midterm Physics Exam',
      totalMarks: 50,
      passingMarks: 20,
      status: 'closed',
      createdBy: w.ownerA._id,
    });

    const att1 = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessmentDoc._id,
      studentId: stu1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'seed1',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 1,
      assessmentSnapshot: {
        title: assessmentDoc.title,
        assessmentType: 'class_test',
        durationMinutes: 60,
        totalMarks: 50,
        passingMarks: 20,
        questionCount: 1,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    const att2 = await AssessmentAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessmentDoc._id,
      studentId: stu2._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'seed2',
      expiresAt: new Date(Date.now() + 3600_000),
      status: 'submitted',
      totalQuestions: 1,
      assessmentSnapshot: {
        title: assessmentDoc.title,
        assessmentType: 'class_test',
        durationMinutes: 60,
        totalMarks: 50,
        passingMarks: 20,
        questionCount: 1,
        orderedItems: [],
      },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });

    await AssessmentEvaluation.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        assessmentId: assessmentDoc._id,
        attemptId: att1._id,
        studentId: stu1._id,
        attemptNumber: 1,
        totalMarks: 42,
        maximumMarks: 50,
        percentage: 84,
        passed: true,
        totalQuestions: 1,
        pendingManualCount: 0,
        evaluationStatus: 'evaluated',
        overallFeedback: 'Strong conceptual accuracy',
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        assessmentId: assessmentDoc._id,
        attemptId: att2._id,
        studentId: stu2._id,
        attemptNumber: 1,
        totalMarks: 20,
        maximumMarks: 50,
        percentage: 40,
        passed: true,
        totalQuestions: 1,
        pendingManualCount: 1,
        evaluationStatus: 'pending_manual_review',
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);

    quizDoc = await Quiz.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      subjectId: subjPhy._id,
      batchIds: [batchA._id],
      title: 'Electrostatics Drill',
      totalMarks: 20,
      passingMarks: 8,
      status: 'active',
      createdBy: w.ownerA._id,
    });

    await QuizAttempt.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      quizId: quizDoc._id,
      studentId: stu1._id,
      startedByUserId: w.studentA1._id,
      attemptNumber: 1,
      attemptSeed: 'qseed1',
      totalQuestions: 2,
      status: 'submitted',
      quizSnapshot: { title: quizDoc.title, quizType: 'practice', totalMarks: 20 },
      scoreSummary: { awardedMarks: 18, maximumMarks: 20, percentage: 90, passed: true },
      createdBy: w.studentA1._id,
      updatedBy: w.studentA1._id,
    });
  });

  it('blocks incomplete subjective evaluations from non-provisional assessment consolidation and allows explicit provisional opt-in', async () => {
    const strictRes = await aggSvc.consolidateAssessmentResults({
      access: ownerAccess,
      assessmentId: assessmentDoc._id,
      options: { allowProvisional: false },
    });
    assert.equal(strictRes.createdCount, 1);
    assert.equal(strictRes.blockedIncompleteCount, 1);

    const provRes = await aggSvc.consolidateAssessmentResults({
      access: ownerAccess,
      assessmentId: assessmentDoc._id,
      options: { allowProvisional: true },
    });
    assert.equal(provRes.createdCount, 1);
    assert.equal(provRes.updatedCount, 1);

    const stu2Res = await Result.findOne({ studentId: stu2._id, assessmentId: assessmentDoc._id }).byTenant(w.A._id).lean();
    assert.equal(stu2Res.isProvisional, true);
    assert.equal(stu2Res.completionState, 'pending_evaluation');
  });

  it('consolidates quiz results and multi-component term results while writing immutable audit trails', async () => {
    const quizOut = await aggSvc.consolidateQuizResults({ access: ownerAccess, quizId: quizDoc._id });
    assert.equal(quizOut.createdCount, 1);

    const termOut = await aggSvc.consolidateTermResults({
      access: ownerAccess,
      payload: {
        batchId: batchA._id,
        termCode: 'TERM-1',
        title: 'Term 1 Physics Report',
        assessmentIds: [assessmentDoc._id],
        quizIds: [quizDoc._id],
        allowProvisional: true,
      },
    });
    assert.equal(termOut.createdCount, 2);

    const stu1Term = await Result.findOne({ studentId: stu1._id, sourceType: 'consolidated_term' }).byTenant(w.A._id).lean();
    assert.equal(stu1Term.obtainedMarks, 60);
    assert.equal(stu1Term.maximumMarks, 70);
    assert.equal(stu1Term.isProvisional, false);
    assert.equal(stu1Term.subjectBreakdowns.length, 2);

    const stu2Term = await Result.findOne({ studentId: stu2._id, sourceType: 'consolidated_term' }).byTenant(w.A._id).lean();
    assert.equal(stu2Term.isProvisional, true);
    assert.equal(stu2Term.missingEvaluationCount, 1); // missing quiz attempt + pending manual

    const audits = await ResultAuditHistory.find({ resultId: stu1Term._id }).byTenant(w.A._id).lean();
    assert.equal(audits.length, 1);
    assert.equal(audits[0].action, 'generated');
  });
});
