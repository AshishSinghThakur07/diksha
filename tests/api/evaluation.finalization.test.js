// tests/api/evaluation.finalization.test.js
// Module 31 Sprint 07 — Marks Aggregation, Explicit Finalization, Authorized Re-evaluation & Release Policy Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

const evalSvc = src('services/evaluation/assessmentEvaluation.service');
const manualSvc = src('services/evaluation/evaluationManual.service');

let http;
let w;
let subjectMath;
let batchA1;
let studentDoc;
let tutorProfile;
let qMcq;
let qEssay;
let asm;

describe('Module 31 Sprint 07 — Finalization, Authorized Re-evaluation, Release Policies & Policy Preservation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Question,
      QuestionEvaluation,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectMath, studentDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Calculus', subjectCode: 'CALC317', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3107',
        firstName: 'Dev',
        lastName: 'Sharma',
        email: 'dev3107@test.local',
        phone: '9876503107',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3107',
        firstName: 'Kiran',
        lastName: 'Desai',
        email: 'kiran3107@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutorProfile._id,
        branchId: w.a1._id,
        assignedBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Finalization Batch',
      batchCode: 'FB-3107',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    qMcq = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectMath._id),
          questionType: 'single_choice',
          questionText: 'Integral of cos(x)?',
          options: [{ optionId: 'c1', text: 'sin(x)' }, { optionId: 'c2', text: '-sin(x)' }],
          answerKey: { correctOptionIds: ['c1'] },
          marks: 4,
          negativeMarks: 1,
          status: 'published',
        },
      })
    ).body.data.question;

    qEssay = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectMath._id),
          questionType: 'descriptive',
          questionText: 'Explain Fundamental Theorem of Calculus.',
          answerKey: { rubric: 'Part 1 and Part 2 proofs' },
          marks: 6,
          status: 'published',
        },
      })
    ).body.data.question;

    asm = (
      await http.post('/api/assessments', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectMath._id),
          batchIds: [String(batchA1._id)],
          title: 'Calculus Evaluation Exam',
          durationMinutes: 40,
          passingMarks: 5,
          resultReleasePolicy: 'immediate',
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 90 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qMcq._id }, { questionId: qEssay._id }] },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });
  });

  const makeAccess = (userDoc, role) => ({
    userId: userDoc._id,
    instituteId: userDoc.instituteId,
    role,
    branchGrants: new Map(),
  });

  it('blocks premature finalization & student reads while pending manual review, finalizes cleanly, supports audited re-evaluation & preserves frozen policy', async () => {
    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    const attemptId = startRes.body.data.attempt._id;
    const mcqOpt = startRes.body.data.questions.find((q) => q.questionId === String(qMcq._id)).options.find((o) => o.text === 'sin(x)');

    await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, {
      as: w.studentA1,
      body: {
        items: [
          { questionId: String(qMcq._id), response: { selectedOptionIds: [mcqOpt.optionId] } },
          { questionId: String(qEssay._id), response: { textResponse: 'Area under derivative equals net change.' } },
        ],
      },
    });
    await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });

    const ownerAccess = makeAccess(w.ownerA, 'INSTITUTE_ADMIN');
    const studentAccess = makeAccess(w.studentA1, 'STUDENT');

    // Initial automated pass queues descriptive question
    await evalSvc.evaluateSubmittedAttempt({ instituteId: w.A._id, attemptId, actorUserId: w.ownerA._id, actorLabel: 'INSTITUTE_ADMIN' });

    // Student cannot read incomplete pending_manual_review evaluation
    await assert.rejects(
      () => evalSvc.getEvaluationForAttempt({ access: studentAccess, attemptId }),
      /pending review/i
    );

    // Finalizing before manual grading rejects cleanly
    await assert.rejects(
      () => evalSvc.finalizeAttemptEvaluation({ access: ownerAccess, attemptId }),
      /manual question\(s\) remain/i
    );

    // Save draft only -> still blocked from finalization
    await manualSvc.gradeManualQuestion({
      access: ownerAccess,
      attemptId,
      questionId: String(qEssay._id),
      payload: { awardedMarks: 4, feedback: 'Good start', isDraft: true },
    });
    await assert.rejects(
      () => evalSvc.finalizeAttemptEvaluation({ access: ownerAccess, attemptId }),
      /manual question\(s\) remain/i
    );

    // Enter final marks (5) -> finalize cleanly -> objective 4 + subjective 5 = 9/10 (90% passed)
    await manualSvc.gradeManualQuestion({
      access: ownerAccess,
      attemptId,
      questionId: String(qEssay._id),
      payload: { awardedMarks: 5, feedback: 'Complete theorem statement', isDraft: false },
    });
    const fin = await evalSvc.finalizeAttemptEvaluation({ access: ownerAccess, attemptId });
    assert.equal(fin.evaluation.evaluationStatus, 'evaluated');
    assert.equal(fin.evaluation.totalMarks, 9);
    assert.equal(fin.evaluation.percentage, 90);
    assert.equal(fin.evaluation.passed, true);

    // Now student views evaluation safely WITHOUT answer keys
    const stuView = await evalSvc.getEvaluationForAttempt({ access: studentAccess, attemptId });
    assert.equal(stuView.evaluation.totalMarks, 9);
    assert.equal(stuView.questions.every((q) => q.answerKey === undefined), true);

    // Mutate Assessment passingMarks later -> re-evaluating historical attempt preserves original policySnapshot!
    await Assessment.updateOne({ _id: asm._id }, { $set: { passingMarks: 10, negativeMarkingPolicy: 'disabled' } }).byTenant(w.A._id);

    const reEval = await evalSvc.reEvaluateAttempt({
      access: ownerAccess,
      attemptId,
      payload: {
        reason: 'Approved partial step-marking grace after moderation review',
        questionUpdates: [{ questionId: String(qEssay._id), awardedMarks: 6, feedback: 'Full marks after rubric moderation' }],
      },
    });
    assert.equal(reEval.evaluation.evaluationStatus, 're_evaluated');
    assert.equal(reEval.evaluation.reEvaluationCount, 1);
    assert.equal(reEval.evaluation.totalMarks, 10);
    assert.equal(reEval.evaluation.percentage, 100);
    // Original frozen policySnapshot passingMarks (5) stays preserved, NOT overwritten by later assessment edits (10)
    assert.equal(reEval.evaluation.policySnapshot.passingMarks, 5);
    assert.equal(reEval.evaluation.evaluationHistory.at(-1).action, 're_evaluated');
  });
});
