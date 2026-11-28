// server/src/models/AssessmentAttempt.js
// Server-authoritative Student Assessment Attempt model for DIKSHA Examination Runtime (Module 30).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const {
  ASSESSMENT_TYPES,
  NEGATIVE_MARKING_POLICIES,
  NAVIGATION_POLICIES,
  REVIEW_POLICIES,
  RESULT_RELEASE_POLICIES,
  SUBMISSION_POLICIES,
} = require('./Assessment');
const { QUESTION_TYPES } = require('./Question');

const ATTEMPT_STATUSES = Object.freeze({
  IN_PROGRESS:    'in_progress',
  SUBMITTED:      'submitted',
  AUTO_SUBMITTED: 'auto_submitted',
  ABANDONED:      'abandoned',
  INVALIDATED:    'invalidated',
});

const TERMINAL_ATTEMPT_STATUSES = new Set([
  ATTEMPT_STATUSES.SUBMITTED,
  ATTEMPT_STATUSES.AUTO_SUBMITTED,
  ATTEMPT_STATUSES.ABANDONED,
  ATTEMPT_STATUSES.INVALIDATED,
]);

const orderedManifestItemSchema = new mongoose.Schema(
  {
    assessmentQuestionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AssessmentQuestion', required: true },
    questionId:           { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    questionVersion:      { type: Number, required: true, min: 1 },
    order:                { type: Number, required: true, min: 1 },
    sectionTitle:         { type: String, trim: true, default: 'General' },
    questionType:         { type: String, required: true, enum: QUESTION_TYPES },
    marks:                { type: Number, required: true, min: 0.25 },
    negativeMarks:        { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const frozenAttemptAssessmentSchema = new mongoose.Schema(
  {
    title:                 { type: String, required: true, trim: true, maxlength: 200 },
    assessmentType:        { type: String, required: true, enum: ASSESSMENT_TYPES },
    durationMinutes:       { type: Number, required: true, min: 1, max: 1440 },
    totalMarks:            { type: Number, required: true, min: 0 },
    passingMarks:          { type: Number, default: 0, min: 0 },
    negativeMarkingPolicy: { type: String, enum: Object.values(NEGATIVE_MARKING_POLICIES), default: NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT },
    customNegativeRatio:   { type: Number, default: 0.25, min: 0, max: 1 },
    navigationPolicy:      { type: String, enum: Object.values(NAVIGATION_POLICIES), default: NAVIGATION_POLICIES.FREE },
    reviewPolicy:          { type: String, enum: Object.values(REVIEW_POLICIES), default: REVIEW_POLICIES.ALLOW_REVIEW_BEFORE_SUBMIT },
    resultReleasePolicy:   { type: String, enum: Object.values(RESULT_RELEASE_POLICIES), default: RESULT_RELEASE_POLICIES.IMMEDIATE },
    submissionPolicy:      { type: String, enum: Object.values(SUBMISSION_POLICIES), default: SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT },
    shuffleQuestions:      { type: Boolean, default: false },
    shuffleOptions:        { type: Boolean, default: false },
    questionCount:         { type: Number, required: true, min: 1 },
    orderedItems:          { type: [orderedManifestItemSchema], default: [] },
  },
  { _id: false }
);

const assessmentAttemptSchema = new mongoose.Schema(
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
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    startedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Authenticated user ID is required'],
      immutable: true,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      immutable: true,
    },
    attemptSeed: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
      immutable: true,
    },
    assessmentSnapshot: {
      type: frozenAttemptAssessmentSchema,
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
      immutable: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      immutable: true,
    },
    lastActivityAt: {
      type: Date,
      default: () => new Date(),
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    autoSubmittedAt: {
      type: Date,
      default: null,
    },
    invalidatedAt: {
      type: Date,
      default: null,
    },
    invalidatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    invalidationReason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(ATTEMPT_STATUSES),
      default: ATTEMPT_STATUSES.IN_PROGRESS,
    },
    totalQuestions:       { type: Number, required: true, min: 1 },
    answeredCount:        { type: Number, default: 0, min: 0 },
    markedForReviewCount: { type: Number, default: 0, min: 0 },
    visitedCount:         { type: Number, default: 0, min: 0 },
    currentQuestionIndex: { type: Number, default: 0, min: 0 },
    clientStartRequestId: {
      type: String,
      trim: true,
      default: undefined,
      maxlength: 120,
    },
    clientSubmitRequestId: {
      type: String,
      trim: true,
      default: undefined,
      maxlength: 120,
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'assessment_attempts',
  }
);

assessmentAttemptSchema.pre('validate', function validateTimingInvariants() {
  if (this.expiresAt && this.startedAt && this.expiresAt <= this.startedAt) {
    this.invalidate('expiresAt', 'Attempt expiry must be strictly after startedAt.');
  }
});

// Enforce strict attempt numbering per student per assessment
assessmentAttemptSchema.index(
  { instituteId: 1, assessmentId: 1, studentId: 1, attemptNumber: 1 },
  { unique: true, name: 'idx_attempt_unique_number' }
);

// Guarantees atomically at DB level that a student never spawns 2 simultaneous in_progress attempts
assessmentAttemptSchema.index(
  { instituteId: 1, assessmentId: 1, studentId: 1 },
  {
    unique: true,
    name: 'idx_attempt_single_active',
    partialFilterExpression: { status: ATTEMPT_STATUSES.IN_PROGRESS },
  }
);

assessmentAttemptSchema.index(
  { instituteId: 1, studentId: 1, status: 1, createdAt: -1 },
  { name: 'idx_attempt_student_status' }
);
assessmentAttemptSchema.index(
  { instituteId: 1, assessmentId: 1, status: 1 },
  { name: 'idx_attempt_assessment_status' }
);
assessmentAttemptSchema.index(
  { status: 1, expiresAt: 1 },
  { name: 'idx_attempt_expiry_sweep' }
);
assessmentAttemptSchema.index(
  { instituteId: 1, startedByUserId: 1, clientStartRequestId: 1 },
  {
    unique: true,
    name: 'idx_attempt_start_idem',
    partialFilterExpression: { clientStartRequestId: { $type: 'string' } },
  }
);

assessmentAttemptSchema.plugin(tenantScope);

const AssessmentAttempt = mongoose.model('AssessmentAttempt', assessmentAttemptSchema);

module.exports = AssessmentAttempt;
module.exports.ATTEMPT_STATUSES = ATTEMPT_STATUSES;
module.exports.TERMINAL_ATTEMPT_STATUSES = TERMINAL_ATTEMPT_STATUSES;
