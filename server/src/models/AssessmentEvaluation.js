// server/src/models/AssessmentEvaluation.js
// Tenant-scoped, idempotent Attempt-Level Evaluation Aggregate Model (Module 31).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { NEGATIVE_MARKING_POLICIES, RESULT_RELEASE_POLICIES } = require('./Assessment');
const {
  PARTIAL_MARKING_MODES,
  PARTIAL_WRONG_PENALTY_MODES,
  UNANSWERED_POLICIES,
} = require('../services/mcq/mcqContracts');
const { EVALUATION_POLICY_VERSION } = require('../services/questions/advancedQuestionContracts');

const EVALUATION_STATUSES = Object.freeze({
  PENDING:               'pending',
  IN_PROGRESS:           'in_progress',
  PENDING_MANUAL_REVIEW: 'pending_manual_review',
  EVALUATED:             'evaluated',
  RE_EVALUATED:          're_evaluated',
  FAILED:                'failed',
});

const EVALUATION_HISTORY_ACTIONS = Object.freeze([
  'created',
  'auto_graded',
  'manual_draft_saved',
  'manual_finalized',
  're_evaluated',
  'failed',
]);

const policySnapshotSchema = new mongoose.Schema(
  {
    negativeMarkingPolicy: {
      type: String,
      enum: Object.values(NEGATIVE_MARKING_POLICIES),
      default: NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT,
    },
    customNegativeRatio:     { type: Number, default: 0.25, min: 0, max: 1 },
    partialMarkingMode:      { type: String, enum: Object.values(PARTIAL_MARKING_MODES), default: PARTIAL_MARKING_MODES.NONE },
    partialWrongPenaltyMode: { type: String, enum: Object.values(PARTIAL_WRONG_PENALTY_MODES), default: PARTIAL_WRONG_PENALTY_MODES.NEGATIVE_MARKS },
    unansweredPolicy:        { type: String, enum: Object.values(UNANSWERED_POLICIES), default: UNANSWERED_POLICIES.ZERO },
    roundDecimals:           { type: Number, default: 2, min: 0, max: 4 },
    passingMarks:            { type: Number, default: 0, min: 0 },
    resultReleasePolicy:     { type: String, enum: Object.values(RESULT_RELEASE_POLICIES), default: RESULT_RELEASE_POLICIES.IMMEDIATE },
    policyVersion:           { type: String, default: EVALUATION_POLICY_VERSION },
  },
  { _id: false }
);

const evaluationHistoryEntrySchema = new mongoose.Schema(
  {
    version:        { type: Number, required: true, min: 1 },
    action:         { type: String, required: true, enum: EVALUATION_HISTORY_ACTIONS },
    previousStatus: { type: String, default: null },
    nextStatus:     { type: String, required: true },
    objectiveMarks: { type: Number, default: 0 },
    subjectiveMarks: { type: Number, default: 0 },
    totalMarks:     { type: Number, default: 0 },
    maximumMarks:   { type: Number, default: 0 },
    reason:         { type: String, trim: true, default: '', maxlength: 500 },
    actorId:        { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorLabel:     { type: String, trim: true, default: 'system', maxlength: 120 },
    occurredAt:     { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const assessmentEvaluationSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    assessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assessment',
      required: [true, 'Assessment ID is required'],
      immutable: true,
    },
    assessmentVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
      immutable: true,
    },
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentAttempt',
      required: [true, 'Attempt ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
      immutable: true,
    },
    objectiveMarks:        { type: Number, default: 0 },
    subjectiveMarks:       { type: Number, default: 0 },
    totalMarks:            { type: Number, default: 0 },
    maximumMarks:          { type: Number, required: true, min: 0 },
    negativeMarksDeducted: { type: Number, default: 0, min: 0 },
    percentage:            { type: Number, default: 0, min: -100, max: 100 },
    passed:                { type: Boolean, default: false },
    totalQuestions:        { type: Number, required: true, min: 1 },
    evaluatedQuestions:    { type: Number, default: 0, min: 0 },
    pendingManualCount:    { type: Number, default: 0, min: 0 },
    correctCount:          { type: Number, default: 0, min: 0 },
    incorrectCount:        { type: Number, default: 0, min: 0 },
    partialCount:          { type: Number, default: 0, min: 0 },
    unansweredCount:       { type: Number, default: 0, min: 0 },
    invalidResponseCount:  { type: Number, default: 0, min: 0 },
    evaluationStatus: {
      type: String,
      required: true,
      enum: Object.values(EVALUATION_STATUSES),
      default: EVALUATION_STATUSES.PENDING,
    },
    policyVersion: {
      type: String,
      required: true,
      default: EVALUATION_POLICY_VERSION,
    },
    policySnapshot: {
      type: policySnapshotSchema,
      default: () => ({}),
    },
    evaluatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    evaluatedByLabel: {
      type: String,
      trim: true,
      default: 'system',
      maxlength: 120,
    },
    evaluatedAt: {
      type: Date,
      default: null,
    },
    finalizedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    finalizedAt: {
      type: Date,
      default: null,
    },
    reEvaluationCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastError: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    evaluationHistory: {
      type: [evaluationHistoryEntrySchema],
      default: () => [],
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'assessment_evaluations',
  }
);

assessmentEvaluationSchema.pre('validate', function validateScoreBounds() {
  if (Number(this.totalMarks) > Number(this.maximumMarks) + 1e-6) {
    this.invalidate('totalMarks', 'Evaluated total marks cannot exceed maximum marks.');
  }
  if (Number(this.subjectiveMarks) < 0) {
    this.invalidate('subjectiveMarks', 'Subjective marks cannot be negative.');
  }
});

assessmentEvaluationSchema.index(
  { instituteId: 1, attemptId: 1 },
  { unique: true, name: 'idx_aeval_attempt_unique' }
);
assessmentEvaluationSchema.index(
  { instituteId: 1, assessmentId: 1, studentId: 1, attemptNumber: -1 },
  { name: 'idx_aeval_asm_student' }
);
assessmentEvaluationSchema.index(
  { instituteId: 1, evaluationStatus: 1, updatedAt: -1 },
  { name: 'idx_aeval_status' }
);
assessmentEvaluationSchema.index(
  { instituteId: 1, studentId: 1, evaluatedAt: -1 },
  { name: 'idx_aeval_student' }
);

assessmentEvaluationSchema.plugin(tenantScope);

const AssessmentEvaluation = mongoose.model('AssessmentEvaluation', assessmentEvaluationSchema);

module.exports = AssessmentEvaluation;
module.exports.EVALUATION_STATUSES = EVALUATION_STATUSES;
module.exports.EVALUATION_HISTORY_ACTIONS = EVALUATION_HISTORY_ACTIONS;
