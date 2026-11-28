// server/src/models/Quiz.js
// Tenant-scoped Formative, Practice, Chapter, Topic & Batch Quiz Model (Module 32).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { QUESTION_TYPES, EVALUATION_METHODS } = require('./Question');

const QUIZ_TYPES = Object.freeze([
  'practice',
  'topic_revision',
  'chapter',
  'batch',
  'timed',
  'untimed',
  'teacher_assigned',
  'self_practice',
]);

const QUIZ_VISIBILITIES = Object.freeze({
  BATCH_RESTRICTED: 'batch_restricted',
  BRANCH_WIDE:      'branch_wide',
  INSTITUTE_WIDE:   'institute_wide',
  SELF_ONLY:        'self_only',
});

const QUIZ_STATUSES = Object.freeze({
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  ACTIVE:    'active',
  CLOSED:    'closed',
  ARCHIVED:  'archived',
});

const QUIZ_SCORING_POLICIES = Object.freeze({
  STANDARD:     'standard',
  NO_NEGATIVE:  'no_negative',
  CUSTOM_RATIO: 'custom_ratio',
});

const QUIZ_RESULT_VISIBILITIES = Object.freeze({
  IMMEDIATE_WITH_EXPLANATIONS: 'immediate_with_explanations',
  IMMEDIATE_SCORE_ONLY:        'immediate_score_only',
  AFTER_SUBMIT:                'after_submit',
  AFTER_CLOSE:                 'after_close',
  HIDDEN:                      'hidden',
});

const quizQuestionItemSchema = new mongoose.Schema(
  {
    questionId:            { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    questionVersion:       { type: Number, required: true, min: 1, default: 1 },
    order:                 { type: Number, required: true, min: 1 },
    questionType:          { type: String, required: true, enum: QUESTION_TYPES },
    evaluationMethod:      { type: String, enum: Object.values(EVALUATION_METHODS), default: EVALUATION_METHODS.AUTO },
    marks:                 { type: Number, required: true, min: 0.25, max: 1000 },
    negativeMarks:         { type: Number, default: 0, min: 0, max: 1000 },
    partialMarkingAllowed: { type: Boolean, default: true },
    questionSnapshot:      { type: mongoose.Schema.Types.Mixed, required: true },
    snapshotAnswerKey:     { type: mongoose.Schema.Types.Mixed, select: false, default: () => ({}) },
    snapshotExplanation:   { type: String, select: false, default: '', maxlength: 5000 },
  },
  { _id: false }
);

const quizSchema = new mongoose.Schema(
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
    chapterNumbers: { type: [Number], default: [] },
    topics:         { type: [String], default: [] },
    title: {
      type: String,
      required: [true, 'Quiz title is required'],
      trim: true,
      minlength: [3, 'Quiz title must be at least 3 characters'],
      maxlength: [200, 'Quiz title cannot exceed 200 characters'],
    },
    description:  { type: String, trim: true, default: '', maxlength: 3000 },
    instructions: { type: String, trim: true, default: '', maxlength: 5000 },
    quizType: {
      type: String,
      required: true,
      enum: QUIZ_TYPES,
      default: 'practice',
    },
    isSelfPractice: {
      type: Boolean,
      default: false,
      immutable: true,
    },
    ownerStudentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
      immutable: true,
    },
    visibility: {
      type: String,
      enum: Object.values(QUIZ_VISIBILITIES),
      default: QUIZ_VISIBILITIES.BATCH_RESTRICTED,
    },
    batchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
    },
    questions:             { type: [quizQuestionItemSchema], default: [] },
    questionCount:         { type: Number, default: 0, min: 0 },
    totalMarks:            { type: Number, default: 0, min: 0 },
    passingMarks:          { type: Number, default: 0, min: 0 },
    durationMinutes:       { type: Number, default: null, min: 1, max: 360 },
    attemptLimit:          { type: Number, default: 0, min: 0, max: 50 }, // 0 = unlimited practice retries
    randomizeQuestions:    { type: Boolean, default: false },
    randomizeOptions:      { type: Boolean, default: true },
    scoringPolicy: {
      type: String,
      enum: Object.values(QUIZ_SCORING_POLICIES),
      default: QUIZ_SCORING_POLICIES.NO_NEGATIVE,
    },
    customNegativeRatio:   { type: Number, default: 0.25, min: 0, max: 1 },
    partialMarkingEnabled: { type: Boolean, default: true },
    startsAt:              { type: Date, default: null },
    endsAt:                { type: Date, default: null },
    scheduledPublishAt:    { type: Date, default: null },
    publishedAt:           { type: Date, default: null },
    closedAt:              { type: Date, default: null },
    archivedAt:            { type: Date, default: null },
    resultVisibility: {
      type: String,
      enum: Object.values(QUIZ_RESULT_VISIBILITIES),
      default: QUIZ_RESULT_VISIBILITIES.IMMEDIATE_WITH_EXPLANATIONS,
    },
    showExplanations:      { type: Boolean, default: true },
    allowReview:           { type: Boolean, default: true },
    status: {
      type: String,
      required: true,
      enum: Object.values(QUIZ_STATUSES),
      default: QUIZ_STATUSES.DRAFT,
    },
    quizVersion:    { type: Number, default: 1, min: 1 },
    attemptCount:   { type: Number, default: 0, min: 0 },
    snapshotLocked: { type: Boolean, default: false },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'quizzes',
  }
);

quizSchema.pre('validate', function validateQuizRules() {
  if (this.isSelfPractice && !this.ownerStudentId) {
    this.invalidate('ownerStudentId', 'Self-practice quiz must belong to an owning student.');
  }
  if (this.startsAt && this.endsAt && new Date(this.endsAt) <= new Date(this.startsAt)) {
    this.invalidate('endsAt', 'Quiz end date must be after start date.');
  }
  if (this.totalMarks > 0 && this.passingMarks > this.totalMarks) {
    this.invalidate('passingMarks', 'Passing marks cannot exceed total marks.');
  }
  if (Array.isArray(this.questions)) {
    for (const q of this.questions) {
      if (Number(q.negativeMarks || 0) > Number(q.marks || 0)) {
        this.invalidate('questions', 'Question negative marks cannot exceed positive marks.');
        break;
      }
    }
  }
});

quizSchema.methods.toSafeJSON = function toSafeJSON({ includeAnswerKey = false } = {}) {
  const plain = typeof this.toObject === 'function' ? this.toObject({ virtuals: false }) : { ...this };
  if (!includeAnswerKey && Array.isArray(plain.questions)) {
    plain.questions = plain.questions.map((q) => {
      const copy = { ...q };
      delete copy.snapshotAnswerKey;
      delete copy.snapshotExplanation;
      return copy;
    });
  }
  return plain;
};

quizSchema.index({ instituteId: 1, status: 1, createdAt: -1 }, { name: 'idx_quiz_status_created' });
quizSchema.index({ instituteId: 1, ownerStudentId: 1, isSelfPractice: 1, status: 1 }, { name: 'idx_quiz_self_practice' });
quizSchema.index({ instituteId: 1, batchIds: 1, status: 1 }, { name: 'idx_quiz_batch_status' });
quizSchema.index({ instituteId: 1, subjectId: 1, quizType: 1, status: 1 }, { name: 'idx_quiz_subject_type' });

quizSchema.plugin(tenantScope);

const Quiz = mongoose.model('Quiz', quizSchema);

module.exports = Quiz;
module.exports.QUIZ_TYPES = QUIZ_TYPES;
module.exports.QUIZ_VISIBILITIES = QUIZ_VISIBILITIES;
module.exports.QUIZ_STATUSES = QUIZ_STATUSES;
module.exports.QUIZ_SCORING_POLICIES = QUIZ_SCORING_POLICIES;
module.exports.QUIZ_RESULT_VISIBILITIES = QUIZ_RESULT_VISIBILITIES;
