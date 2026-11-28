// server/src/models/QuizAttempt.js
// Server-authoritative Interactive Quiz Attempt & Module-31-Graded Outcome Model (Module 32).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { QUESTION_TYPES } = require('./Question');
const { QUIZ_SCORING_POLICIES, QUIZ_RESULT_VISIBILITIES } = require('./Quiz');

const QUIZ_ATTEMPT_STATUSES = Object.freeze({
  IN_PROGRESS:    'in_progress',
  SUBMITTED:      'submitted',
  AUTO_SUBMITTED: 'auto_submitted',
  ABANDONED:      'abandoned',
});

const quizResponseEntrySchema = new mongoose.Schema(
  {
    questionId:       { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    questionVersion:  { type: Number, required: true, min: 1, default: 1 },
    questionType:     { type: String, required: true, enum: QUESTION_TYPES },
    order:            { type: Number, required: true, min: 1 },
    responsePayload:  { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    isAnswered:       { type: Boolean, default: false },
    flaggedForReview: { type: Boolean, default: false },
    revision:         { type: Number, default: 1, min: 1 },
    savedAt:          { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const quizScoreSummarySchema = new mongoose.Schema(
  {
    objectiveMarks:        { type: Number, default: 0 },
    subjectiveMarks:       { type: Number, default: 0 },
    awardedMarks:          { type: Number, default: 0 },
    maximumMarks:          { type: Number, default: 0 },
    percentage:            { type: Number, default: 0 },
    passed:                { type: Boolean, default: false },
    correctCount:          { type: Number, default: 0 },
    incorrectCount:        { type: Number, default: 0 },
    partialCount:          { type: Number, default: 0 },
    unansweredCount:       { type: Number, default: 0 },
    negativeMarksDeducted: { type: Number, default: 0 },
    pendingManualCount:    { type: Number, default: 0 },
    policyVersion:         { type: String, default: '' },
  },
  { _id: false }
);

const quizAttemptSchema = new mongoose.Schema(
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
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      required: [true, 'Quiz ID is required'],
      immutable: true,
    },
    quizVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    startedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Authenticated User ID is required'],
      immutable: true,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    attemptSeed: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
      immutable: true,
    },
    isSelfPractice: { type: Boolean, default: false, immutable: true },
    quizSnapshot: {
      title:                 { type: String, required: true, trim: true, maxlength: 200 },
      quizType:              { type: String, required: true },
      durationMinutes:       { type: Number, default: null },
      totalMarks:            { type: Number, required: true, min: 0 },
      passingMarks:          { type: Number, default: 0, min: 0 },
      scoringPolicy:         { type: String, enum: Object.values(QUIZ_SCORING_POLICIES), default: QUIZ_SCORING_POLICIES.NO_NEGATIVE },
      customNegativeRatio:   { type: Number, default: 0.25, min: 0, max: 1 },
      partialMarkingEnabled: { type: Boolean, default: true },
      resultVisibility:      { type: String, enum: Object.values(QUIZ_RESULT_VISIBILITIES), default: QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS },
      showExplanations:      { type: Boolean, default: true },
      allowReview:           { type: Boolean, default: true },
      randomizeQuestions:    { type: Boolean, default: false },
      randomizeOptions:      { type: Boolean, default: true },
      orderedQuestionIds:    { type: [mongoose.Schema.Types.ObjectId], default: [] },
    },
    responses:       { type: [quizResponseEntrySchema], default: [] },
    startedAt:       { type: Date, required: true, default: () => new Date(), immutable: true },
    expiresAt:       { type: Date, default: null, immutable: true },
    submittedAt:     { type: Date, default: null },
    lastActivityAt:  { type: Date, default: () => new Date() },
    status: {
      type: String,
      required: true,
      enum: Object.values(QUIZ_ATTEMPT_STATUSES),
      default: QUIZ_ATTEMPT_STATUSES.IN_PROGRESS,
    },
    totalQuestions:        { type: Number, required: true, min: 1 },
    answeredCount:         { type: Number, default: 0, min: 0 },
    markedForReviewCount:  { type: Number, default: 0, min: 0 },
    scoreSummary:          { type: quizScoreSummarySchema, default: () => ({}) },
    questionBreakdown:     { type: [mongoose.Schema.Types.Mixed], default: [] },
    evaluatedAt:           { type: Date, default: null },
    clientStartRequestId:  { type: String, trim: true, default: undefined, maxlength: 120 },
    clientSubmitRequestId: { type: String, trim: true, default: undefined, maxlength: 120 },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'quiz_attempts',
  }
);

quizAttemptSchema.index(
  { instituteId: 1, quizId: 1, studentId: 1, attemptNumber: 1 },
  { unique: true, name: 'idx_qatt_attempt_num_unique' }
);
quizAttemptSchema.index(
  { instituteId: 1, quizId: 1, studentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: QUIZ_ATTEMPT_STATUSES.IN_PROGRESS },
    name: 'idx_qatt_single_active_unique',
  }
);
quizAttemptSchema.index(
  { instituteId: 1, startedByUserId: 1, clientStartRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientStartRequestId: { $type: 'string' } },
    name: 'idx_qatt_client_start_unique',
  }
);
quizAttemptSchema.index(
  { instituteId: 1, studentId: 1, submittedAt: -1 },
  { name: 'idx_qatt_student_history' }
);

quizAttemptSchema.plugin(tenantScope);

const QuizAttempt = mongoose.model('QuizAttempt', quizAttemptSchema);

module.exports = QuizAttempt;
module.exports.QUIZ_ATTEMPT_STATUSES = QUIZ_ATTEMPT_STATUSES;
