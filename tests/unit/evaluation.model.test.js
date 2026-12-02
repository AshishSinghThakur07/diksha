const records = require('../helpers/academicRecords');
// tests/unit/evaluation.model.test.js
// Module 31 Sprint 02 — AssessmentEvaluation & QuestionEvaluation Models, Constraints, Indexes & History Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AssessmentEvaluation = src('models/AssessmentEvaluation');
const QuestionEvaluation = src('models/QuestionEvaluation');

let w;

describe('Module 31 Sprint 02 — AssessmentEvaluation & QuestionEvaluation Schemas & Indexes', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AssessmentEvaluation, QuestionEvaluation);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('enforces idempotent unique attempt evaluation and validates upper/lower marks bounds strictly', async () => {
    const { asmId: assessmentId, qId, aqId } = await records.assessmentItems(w.A._id,w.ownerA._id);
    const { _id: studentId } = await records.student(w.A._id,w.a1._id);
    const { _id: attemptId } = await src('models/AssessmentAttempt').create({
      instituteId:w.A._id, assessmentId, studentId, startedByUserId:w.ownerA._id,
      attemptNumber:1, attemptSeed:'evaluation-test', startedAt:new Date(), expiresAt:new Date(Date.now()+60000), totalQuestions:1,
      assessmentSnapshot:{title:'Exam', assessmentType:'class_test', durationMinutes:1,totalMarks:4,questionCount:1,
      orderedItems:[{assessmentQuestionId:aqId,questionId:qId,questionVersion:1,order:1,questionType:'single_choice',marks:4}]},
    });

    const evalDoc = await AssessmentEvaluation.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId,
      assessmentVersion: 1,
      attemptId,
      studentId,
      attemptNumber: 1,
      objectiveMarks: 8,
      subjectiveMarks: 0,
      totalMarks: 8,
      maximumMarks: 10,
      percentage: 80,
      passed: true,
      totalQuestions: 2,
      evaluatedQuestions: 2,
      evaluationStatus: 'evaluated',
      evaluationHistory: [
        {
          version: 1,
          action: 'auto_graded',
          previousStatus: 'pending',
          nextStatus: 'evaluated',
          objectiveMarks: 8,
          subjectiveMarks: 0,
          totalMarks: 8,
          maximumMarks: 10,
        },
      ],
    });

    assert.equal(evalDoc.totalMarks, 8);

    // Duplicate AssessmentEvaluation for same (instituteId, attemptId) rejected cleanly
    await assert.rejects(
      () =>
        AssessmentEvaluation.create({
          instituteId: w.A._id,
          assessmentId,
          attemptId,
          studentId,
          maximumMarks: 10,
          totalQuestions: 2,
        }),
      (err) => err && err.code === 11000
    );

    // Total marks exceeding maximumMarks rejected cleanly
    await assert.rejects(
      () =>
        AssessmentEvaluation.create({
          instituteId: w.A._id,
          assessmentId,
          attemptId: new AssessmentEvaluation.base.Types.ObjectId(),
          studentId,
          totalMarks: 12,
          maximumMarks: 10,
          totalQuestions: 2,
        }),
      /exceed maximum marks/i
    );

    // QuestionEvaluation marks bounds & unique (attemptId, questionId) check
    const qEval = await QuestionEvaluation.create({
      instituteId: w.A._id,
      evaluationId: evalDoc._id,
      attemptId,
      assessmentId,
      studentId,
      questionId: qId,
      order: 1,
      questionType: 'single_choice',
      evaluationType: 'auto',
      status: 'correct',
      awardedMarks: 4,
      maximumMarks: 4,
      maxNegativeDeduction: 1,
      isCorrect: true,
    });
    assert.equal(qEval.awardedMarks, 4);

    await assert.rejects(
      () =>
        QuestionEvaluation.create({
          instituteId: w.A._id,
          evaluationId: evalDoc._id,
          attemptId,
          assessmentId,
          studentId,
          questionId: new QuestionEvaluation.base.Types.ObjectId(),
          order: 2,
          questionType: 'single_choice',
          awardedMarks: 6,
          maximumMarks: 4,
        }),
      /cannot exceed maximum marks/i
    );

    await assert.rejects(
      () =>
        QuestionEvaluation.create({
          instituteId: w.A._id,
          evaluationId: evalDoc._id,
          attemptId,
          assessmentId,
          studentId,
          questionId: new QuestionEvaluation.base.Types.ObjectId(),
          order: 3,
          questionType: 'single_choice',
          awardedMarks: -5,
          maximumMarks: 4,
          maxNegativeDeduction: 1,
        }),
      /negative marking floor/i
    );

    // TenantScope requires .byTenant
    await assert.rejects(() => AssessmentEvaluation.findOne({ _id: evalDoc._id }), /without a valid tenant/i);
  });
});
