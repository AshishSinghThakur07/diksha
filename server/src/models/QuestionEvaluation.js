// server/src/models/QuestionEvaluation.js
// Tenant-scoped Per-Question Grading Breakdown & Auditable Manual Review History Model (Module 31).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { QUESTION_TYPES } = require('./Question');

const QUESTION_EVALUATION_TYPES = Object.freeze({
  AUTO:   'auto',
  MANUAL: 'manual',
  HYBRID: 'hybrid',
});

const QUESTION_EVAL_STATUSES = Object.freeze({
  CORRECT:               'correct',
  INCORRECT:             'incorrect',
  PARTIAL:               'partial',
  UNANSWERED:            'unanswered',
  PENDING_MANUAL_REVIEW: 'pending_manual_review',
  MANUAL_DRAFT:          'manual_draft',
  EVALUATED:             'evaluated',
  RE_EVALUATED:          're_evaluated',
  INVALID_RESPONSE:      'invalid_response',
  ERROR:                 'error',
});

const questionEvalHistorySchema = new mongoose.Schema(
  {
    version:              { type: Number, required: true, min: 1 },
    action:               { type: String, required: true, enum: ['auto_graded', 'manual_draft', 'manual_final', 're_evaluated', 'error'] },
    awardedMarks:         { type: Number, required: true },
    previousAwardedMarks: { type: Number, default: 0 },
    status:               { type: String, required: true, enum: Object.values(QUESTION_EVAL_STATUSES) },
    feedback:             { type: String, trim: true, default: '', maxlength: 2000 },
    reason:               { type: String, trim: true, default: '', maxlength: 500 },
    evaluatorId:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    evaluatedAt:          { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const questionEvaluationSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    evaluationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentEvaluation',
      required: [true, 'AssessmentEvaluation ID is required'],
      immutable: true,
    },
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentAttempt',
      required: [true, 'Attempt ID is required'],
      immutable: true,
    },
    assessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assessment',
      required: [true, 'Assessment ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: [true, 'Question ID is required'],
      immutable: true,
    },
    questionVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    responseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentResponse',
      default: null,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    questionType: {
      type: String,
      required: true,
      enum: QUESTION_TYPES,
    },
    evaluationType: {
      type: String,
      required: true,
      enum: Object.values(QUESTION_EVALUATION_TYPES),
      default: QUESTION_EVALUATION_TYPES.AUTO,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(QUESTION_EVAL_STATUSES),
      default: QUESTION_EVAL_STATUSES.UNANSWERED,
    },
    awardedMarks:         { type: Number, default: 0 },
    maximumMarks:         { type: Number, required: true, min: 0.25 },
    maxNegativeDeduction: { type: Number, default: 0, min: 0 },
    negativeMarksApplied: { type: Number, default: 0, min: 0 },
    requiresManualReview: { type: Boolean, default: false },
    isCorrect:            { type: Boolean, default: false },
    feedback: {
      type: String,
      trim: true,
      default: '',
      maxlength: 2000,
    },
    evaluationNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    evaluatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    evaluatedAt: {
      type: Date,
      default: () => new Date(),
    },
    subBreakdown: {
      type: mongoose.Schema.Types.Mixed,
      default: () => [],
    },
    revisionHistory: {
      type: [questionEvalHistorySchema],
      default: () => [],
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'question_evaluations',
  }
);

questionEvaluationSchema.pre('validate', function validateQuestionMarks() {
  if (Number(this.awardedMarks) > Number(this.maximumMarks) + 1e-6) {
    this.invalidate('awardedMarks', 'Question awarded marks cannot exceed maximum marks.');
  }
  const minAllowed = -Math.max(Number(this.maxNegativeDeduction || 0), Number(this.maximumMarks || 0));
  if (Number(this.awardedMarks) < minAllowed - 1e-6) {
    this.invalidate('awardedMarks', 'Question awarded marks breach minimum negative marking floor.');
  }
});

questionEvaluationSchema.index(
  { instituteId: 1, attemptId: 1, questionId: 1 },
  { unique: true, name: 'idx_qeval_attempt_question_unique' }
);
questionEvaluationSchema.index(
  { instituteId: 1, evaluationId: 1, order: 1 },
  { name: 'idx_qeval_eval_order' }
);
questionEvaluationSchema.index(
  { instituteId: 1, assessmentId: 1, status: 1 },
  { name: 'idx_qeval_asm_status' }
);
questionEvaluationSchema.index(
  { instituteId: 1, status: 1, requiresManualReview: 1 },
  { name: 'idx_qeval_manual_queue' }
);

questionEvaluationSchema.plugin(tenantScope);

const QuestionEvaluation = mongoose.model('QuestionEvaluation', questionEvaluationSchema);

module.exports = QuestionEvaluation;
module.exports.QUESTION_EVALUATION_TYPES = QUESTION_EVALUATION_TYPES;
module.exports.QUESTION_EVAL_STATUSES = QUESTION_EVAL_STATUSES;
