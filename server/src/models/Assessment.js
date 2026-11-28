// server/src/models/Assessment.js
// Centralized tenant-scoped Assessment model for DIKSHA Assessment Builder (Module 29).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const ASSESSMENT_TYPES = Object.freeze([
  'practice_test',
  'class_test',
  'unit_test',
  'mock_exam',
  'scheduled_exam',
  'online_assessment',
]);

const ASSESSMENT_STATUSES = Object.freeze({
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  ACTIVE:    'active',
  CLOSED:    'closed',
  ARCHIVED:  'archived',
});

const ASSESSMENT_VISIBILITY = Object.freeze({
  BATCH_RESTRICTED: 'batch_restricted',
  BRANCH_WIDE:      'branch_wide',
  INSTITUTE_WIDE:   'institute_wide',
});

const NEGATIVE_MARKING_POLICIES = Object.freeze({
  USE_QUESTION_DEFAULT: 'use_question_default',
  DISABLED:             'disabled',
  CUSTOM_RATIO:         'custom_ratio',
});

const NAVIGATION_POLICIES = Object.freeze({
  FREE:       'free',
  SEQUENTIAL: 'sequential',
});

const REVIEW_POLICIES = Object.freeze({
  ALLOW_REVIEW_BEFORE_SUBMIT: 'allow_review_before_submit',
  LOCK_REVIEWED:              'lock_reviewed',
});

const RESULT_RELEASE_POLICIES = Object.freeze({
  IMMEDIATE:   'immediate',
  AFTER_CLOSE: 'after_close',
  MANUAL:      'manual',
});

const SUBMISSION_POLICIES = Object.freeze({
  STRICT_AUTO_SUBMIT: 'strict_auto_submit',
  GRACE_BUFFER:       'grace_buffer',
});

const BLUEPRINT_SELECTION_MODES = Object.freeze(['manual', 'random_pool', 'mixed']);
const MAX_BATCHES_PER_ASSESSMENT = 50;
const MAX_CHAPTERS_PER_ASSESSMENT = 50;
const MAX_TOPICS_PER_ASSESSMENT = 50;

const poolRuleSchema = new mongoose.Schema(
  {
    questionBankId: { type: mongoose.Schema.Types.ObjectId, ref: 'QuestionBank', default: null },
    subjectId:      { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    chapterNumber:  { type: Number, default: null, min: 1, max: 999 },
    difficulty:     { type: String, enum: ['all', 'easy', 'medium', 'hard'], default: 'all' },
    questionType:   { type: String, trim: true, default: 'all', maxlength: 40 },
    requestedCount: { type: Number, required: true, min: 1, max: 200 },
  },
  { _id: false }
);

const blueprintSchema = new mongoose.Schema(
  {
    selectionMode: { type: String, enum: BLUEPRINT_SELECTION_MODES, default: 'manual' },
    seed:          { type: String, trim: true, default: '', maxlength: 120 },
    poolRules:     { type: [poolRuleSchema], default: [] },
    sampledAt:     { type: Date, default: null },
  },
  { _id: false }
);

const assessmentSchema = new mongoose.Schema(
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
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    chapterNumbers: {
      type: [Number],
      default: [],
      validate: [
        {
          validator: (arr) => Array.isArray(arr) && arr.length <= MAX_CHAPTERS_PER_ASSESSMENT,
          message: `At most ${MAX_CHAPTERS_PER_ASSESSMENT} chapters can be linked.`,
        },
        {
          validator: (arr) => (arr || []).every((n) => Number.isInteger(n) && n >= 1 && n <= 999),
          message: 'Chapter numbers must be integers between 1 and 999.',
        },
      ],
    },
    topics: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= MAX_TOPICS_PER_ASSESSMENT,
        message: `At most ${MAX_TOPICS_PER_ASSESSMENT} topics can be linked.`,
      },
    },
    batchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length <= MAX_BATCHES_PER_ASSESSMENT,
        message: `At most ${MAX_BATCHES_PER_ASSESSMENT} batches can be assigned to a single assessment.`,
      },
    },
    assessmentType: {
      type: String,
      required: [true, 'Assessment type is required'],
      enum: ASSESSMENT_TYPES,
      default: 'class_test',
    },
    title: {
      type: String,
      required: [true, 'Assessment title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [3000, 'Description cannot exceed 3000 characters'],
    },
    instructions: {
      type: String,
      trim: true,
      default: '',
      maxlength: [10000, 'Instructions cannot exceed 10000 characters'],
    },

    // Authoritative question/mark aggregates derived from frozen AssessmentQuestion rows
    questionCount: {
      type: Number,
      default: 0,
      min: 0,
      max: 500,
    },
    totalMarks: {
      type: Number,
      default: 0,
      min: 0,
      max: 50000,
    },
    passingMarks: {
      type: Number,
      default: 0,
      min: 0,
      max: 50000,
    },
    negativeMarkingPolicy: {
      type: String,
      enum: Object.values(NEGATIVE_MARKING_POLICIES),
      default: NEGATIVE_MARKING_POLICIES.USE_QUESTION_DEFAULT,
    },
    customNegativeRatio: {
      type: Number,
      default: 0.25,
      min: 0,
      max: 1,
    },

    // Timing & Availability Window
    durationMinutes: {
      type: Number,
      required: [true, 'Duration is required'],
      min: [1, 'Duration must be at least 1 minute'],
      max: [1440, 'Duration cannot exceed 1440 minutes (24 hours)'],
      default: 60,
    },
    startsAt: {
      type: Date,
      default: null,
    },
    endsAt: {
      type: Date,
      default: null,
    },
    scheduledPublishAt: {
      type: Date,
      default: null,
    },
    lateStartGraceMinutes: {
      type: Number,
      default: 0,
      min: 0,
      max: 180,
    },

    // Attempt & Examination Policies
    maxAttempts: {
      type: Number,
      default: 1,
      min: 1,
      max: 100,
      validate: {
        validator: (v) => Number.isInteger(v),
        message: 'Attempt limit must be a whole integer.',
      },
    },
    shuffleQuestions: { type: Boolean, default: false },
    shuffleOptions:   { type: Boolean, default: false },
    navigationPolicy: {
      type: String,
      enum: Object.values(NAVIGATION_POLICIES),
      default: NAVIGATION_POLICIES.FREE,
    },
    reviewPolicy: {
      type: String,
      enum: Object.values(REVIEW_POLICIES),
      default: REVIEW_POLICIES.ALLOW_REVIEW_BEFORE_SUBMIT,
    },
    resultReleasePolicy: {
      type: String,
      enum: Object.values(RESULT_RELEASE_POLICIES),
      default: RESULT_RELEASE_POLICIES.IMMEDIATE,
    },
    submissionPolicy: {
      type: String,
      enum: Object.values(SUBMISSION_POLICIES),
      default: SUBMISSION_POLICIES.STRICT_AUTO_SUBMIT,
    },
    visibility: {
      type: String,
      enum: Object.values(ASSESSMENT_VISIBILITY),
      default: ASSESSMENT_VISIBILITY.BATCH_RESTRICTED,
    },

    blueprint: {
      type: blueprintSchema,
      default: () => ({ selectionMode: 'manual', seed: '', poolRules: [], sampledAt: null }),
    },

    status: {
      type: String,
      enum: Object.values(ASSESSMENT_STATUSES),
      default: ASSESSMENT_STATUSES.DRAFT,
    },
    assessmentVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    parentAssessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assessment',
      default: null,
    },
    snapshotLocked: {
      type: Boolean,
      default: false,
    },
    attemptCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt: { type: Date, default: null },
    closedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    closedAt:    { type: Date, default: null },
    archivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    archivedAt:  { type: Date, default: null },
    clientRequestId: {
      type: String,
      trim: true,
      default: undefined,
      maxlength: 120,
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'assessments',
  }
);

assessmentSchema.pre('validate', function validateAssessmentInvariants() {
  if (this.passingMarks > this.totalMarks && this.totalMarks > 0) {
    this.invalidate('passingMarks', 'Passing marks cannot exceed total marks.');
  }
  if (this.startsAt && this.endsAt && this.endsAt <= this.startsAt) {
    this.invalidate('endsAt', 'End time must be strictly after start time.');
  }
  if (this.scheduledPublishAt && this.endsAt && this.scheduledPublishAt >= this.endsAt) {
    this.invalidate('scheduledPublishAt', 'Scheduled publish time must be before the assessment end time.');
  }
  if (Array.isArray(this.chapterNumbers)) {
    this.chapterNumbers = [...new Set(this.chapterNumbers)].slice(0, MAX_CHAPTERS_PER_ASSESSMENT);
  }
  if (Array.isArray(this.topics)) {
    this.topics = [...new Set(this.topics.map((t) => String(t || '').trim()).filter(Boolean))].slice(0, MAX_TOPICS_PER_ASSESSMENT);
  }
  if (Array.isArray(this.batchIds)) {
    const seen = new Set();
    const uniq = [];
    for (const bid of this.batchIds) {
      const k = String(bid);
      if (k && !seen.has(k)) {
        seen.add(k);
        uniq.push(bid);
      }
    }
    this.batchIds = uniq;
  }
});

assessmentSchema.index({ instituteId: 1, status: 1, createdAt: -1 }, { name: 'idx_asm_inst_status_created' });
assessmentSchema.index({ instituteId: 1, batchIds: 1, status: 1, startsAt: 1 }, { name: 'idx_asm_inst_batches_status' });
assessmentSchema.index({ instituteId: 1, subjectId: 1, courseId: 1, status: 1 }, { name: 'idx_asm_inst_subj_course' });
assessmentSchema.index({ instituteId: 1, createdBy: 1, status: 1 }, { name: 'idx_asm_inst_creator' });
assessmentSchema.index({ instituteId: 1, status: 1, scheduledPublishAt: 1 }, { name: 'idx_asm_inst_sched_pub' });
assessmentSchema.index({ instituteId: 1, status: 1, startsAt: 1, endsAt: 1 }, { name: 'idx_asm_inst_window' });
assessmentSchema.index(
  { instituteId: 1, createdBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_asm_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

assessmentSchema.plugin(tenantScope);

const Assessment = mongoose.model('Assessment', assessmentSchema);

module.exports = Assessment;
module.exports.ASSESSMENT_TYPES = ASSESSMENT_TYPES;
module.exports.ASSESSMENT_STATUSES = ASSESSMENT_STATUSES;
module.exports.ASSESSMENT_VISIBILITY = ASSESSMENT_VISIBILITY;
module.exports.NEGATIVE_MARKING_POLICIES = NEGATIVE_MARKING_POLICIES;
module.exports.NAVIGATION_POLICIES = NAVIGATION_POLICIES;
module.exports.REVIEW_POLICIES = REVIEW_POLICIES;
module.exports.RESULT_RELEASE_POLICIES = RESULT_RELEASE_POLICIES;
module.exports.SUBMISSION_POLICIES = SUBMISSION_POLICIES;
module.exports.BLUEPRINT_SELECTION_MODES = BLUEPRINT_SELECTION_MODES;
