// server/src/models/AssessmentQuestion.js
// Association + immutable question snapshot model for Assessment Builder (Module 29).
// Freezes delivery-safe stem/options/typeConfig alongside select:false snapshotAnswerKey so
// Question Bank edits in Module 26 never mutate live or historical examinations.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { QUESTION_TYPES, DIFFICULTY_LEVELS, EVALUATION_METHODS } = require('./Question');

const SELECTION_ORIGINS = Object.freeze({
  MANUAL:      'manual',
  RANDOM_POOL: 'random_pool',
});

const frozenSnapshotSchema = new mongoose.Schema(
  {
    questionText:      { type: String, required: true, trim: true, maxlength: 10000 },
    options:           { type: [mongoose.Schema.Types.Mixed], default: [] },
    typeConfig:        { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    attachmentFileIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
    attachments:       { type: [mongoose.Schema.Types.Mixed], default: [] },
    difficulty:        { type: String, enum: DIFFICULTY_LEVELS, default: 'medium' },
    topic:             { type: String, trim: true, default: '', maxlength: 150 },
    chapterNumber:     { type: Number, default: null },
    subjectId:         { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { _id: false }
);

const assessmentQuestionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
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
      default: 1,
      min: 1,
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
      default: 1,
      min: 1,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
      max: 1000,
    },
    sectionTitle: {
      type: String,
      trim: true,
      default: 'General',
      maxlength: 120,
    },
    marks: {
      type: Number,
      required: true,
      min: [0.25, 'Question marks must be at least 0.25'],
      max: 1000,
    },
    negativeMarks: {
      type: Number,
      default: 0,
      min: 0,
      max: 1000,
    },
    partialMarkingAllowed: {
      type: Boolean,
      default: false,
    },
    isRequired: {
      type: Boolean,
      default: true,
    },
    questionType: {
      type: String,
      required: true,
      enum: QUESTION_TYPES,
    },
    evaluationMethod: {
      type: String,
      enum: Object.values(EVALUATION_METHODS),
      default: EVALUATION_METHODS.AUTO,
    },
    selectionOrigin: {
      type: String,
      enum: Object.values(SELECTION_ORIGINS),
      default: SELECTION_ORIGINS.MANUAL,
    },
    questionSnapshot: {
      type: frozenSnapshotSchema,
      required: true,
    },
    // Protected answer key & explanation frozen with the assessment snapshot — stripped from unauthorized DTOs.
    snapshotAnswerKey: {
      type: mongoose.Schema.Types.Mixed,
      select: false,
      default: () => ({}),
    },
    snapshotExplanation: {
      type: String,
      select: false,
      default: '',
      maxlength: 5000,
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'assessment_questions',
  }
);

assessmentQuestionSchema.pre('validate', function validateMarksBounds() {
  if (this.negativeMarks > this.marks) {
    this.invalidate('negativeMarks', 'Question negative marks cannot exceed positive marks.');
  }
});

assessmentQuestionSchema.methods.toSafeJSON = function toSafeJSON({ includeAnswerKey = false } = {}) {
  const plain = typeof this.toObject === 'function' ? this.toObject({ virtuals: false }) : { ...this };
  if (!includeAnswerKey) {
    delete plain.snapshotAnswerKey;
    delete plain.snapshotExplanation;
  }
  return plain;
};

assessmentQuestionSchema.index(
  { instituteId: 1, assessmentId: 1, assessmentVersion: 1, questionId: 1 },
  { unique: true, name: 'idx_aq_unique_item' }
);
assessmentQuestionSchema.index(
  { instituteId: 1, assessmentId: 1, assessmentVersion: 1, order: 1 },
  { name: 'idx_aq_ordered' }
);
assessmentQuestionSchema.index(
  { instituteId: 1, questionId: 1 },
  { name: 'idx_aq_question_lookup' }
);

assessmentQuestionSchema.plugin(tenantScope);

const AssessmentQuestion = mongoose.model('AssessmentQuestion', assessmentQuestionSchema);

module.exports = AssessmentQuestion;
module.exports.SELECTION_ORIGINS = SELECTION_ORIGINS;
