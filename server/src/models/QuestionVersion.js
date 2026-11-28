// server/src/models/QuestionVersion.js
// Immutable version history snapshots for DIKSHA Question Bank (Module 26).
// Preserves full historical question state so assessments/attempts remain tamper-proof when live questions evolve.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { QUESTION_TYPES, DIFFICULTY_LEVELS, QUESTION_STATUSES, EVALUATION_METHODS } = require('./Question');

const VERSION_CHANGE_TYPES = Object.freeze(['created', 'updated', 'restored', 'archived']);

const questionSnapshotSchema = new mongoose.Schema(
  {
    branchId:              { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    academicSessionId:     { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', default: null },
    courseId:              { type: mongoose.Schema.Types.ObjectId, ref: 'Course', default: null },
    subjectId:             { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    chapterNumber:         { type: Number, default: null },
    chapterTitle:          { type: String, default: '' },
    topic:                 { type: String, default: '' },
    learningOutcome:       { type: String, default: '' },
    questionType:          { type: String, required: true, enum: QUESTION_TYPES },
    evaluationMethod:      { type: String, required: true, enum: Object.values(EVALUATION_METHODS) },
    questionText:          { type: String, required: true },
    options:               { type: mongoose.Schema.Types.Mixed, default: [] },
    typeConfig:            { type: mongoose.Schema.Types.Mixed, default: {} },
    formatVersion:         { type: String, default: 'diksha.question.v2' },
    answerKey:             { type: mongoose.Schema.Types.Mixed, default: {}, select: false },
    explanation:           { type: String, default: '', select: false },
    difficulty:            { type: String, required: true, enum: DIFFICULTY_LEVELS },
    marks:                 { type: Number, required: true },
    negativeMarks:         { type: Number, default: 0 },
    partialMarkingAllowed: { type: Boolean, default: false },
    tags:                  { type: [String], default: [] },
    attachmentFileIds:     { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'File' }], default: [] },
    status:                { type: String, required: true, enum: Object.values(QUESTION_STATUSES) },
  },
  { _id: false }
);

const questionVersionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: [true, 'Question ID is required'],
      immutable: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    changeType: {
      type: String,
      required: true,
      enum: VERSION_CHANGE_TYPES,
      immutable: true,
    },
    changeNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Change note cannot exceed 300 characters'],
      immutable: true,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    snapshot: {
      type: questionSnapshotSchema,
      required: true,
      immutable: true,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'question_versions',
  }
);

questionVersionSchema.index(
  { instituteId: 1, questionId: 1, version: 1 },
  { unique: true, name: 'idx_qver_unique' }
);
questionVersionSchema.index(
  { instituteId: 1, questionId: 1, createdAt: -1 },
  { name: 'idx_qver_history' }
);

questionVersionSchema.plugin(tenantScope);

const QuestionVersion = mongoose.model('QuestionVersion', questionVersionSchema);

module.exports = QuestionVersion;
module.exports.VERSION_CHANGE_TYPES = VERSION_CHANGE_TYPES;
