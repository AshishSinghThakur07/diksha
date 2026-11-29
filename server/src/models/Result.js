// server/src/models/Result.js
// Centralized, tenant-scoped Academic Result Consolidation & Publication Model (Module 33).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const RESULT_SOURCE_TYPES = Object.freeze({
  ASSESSMENT:        'assessment',
  QUIZ:              'quiz',
  CONSOLIDATED_TERM: 'consolidated_term',
});

const RESULT_STATUSES = Object.freeze({
  DRAFT:          'draft',
  PENDING_REVIEW: 'pending_review',
  FINALIZED:      'finalized',
  PUBLISHED:      'published',
  CORRECTED:      'corrected',
  ARCHIVED:       'archived',
});

const RESULT_COMPLETION_STATES = Object.freeze({
  COMPLETE:           'complete',
  PENDING_EVALUATION: 'pending_evaluation',
  INCOMPLETE_MISSING: 'incomplete_missing',
});

const ROUNDING_MODES = Object.freeze({
  HALF_UP: 'half_up',
  FLOOR:   'floor',
  CEIL:    'ceil',
});

const STUDENT_VISIBLE_RESULT_STATUSES = Object.freeze([
  RESULT_STATUSES.PUBLISHED,
  RESULT_STATUSES.CORRECTED,
]);

const DEFAULT_GRADE_SCALE = Object.freeze([
  { label: 'A+', minPercentage: 90, gradePoint: 10 },
  { label: 'A',  minPercentage: 80, gradePoint: 9 },
  { label: 'B+', minPercentage: 70, gradePoint: 8 },
  { label: 'B',  minPercentage: 60, gradePoint: 7 },
  { label: 'C',  minPercentage: 50, gradePoint: 6 },
  { label: 'D',  minPercentage: 40, gradePoint: 5 },
  { label: 'F',  minPercentage: 0,  gradePoint: 0 },
]);

const gradeBandSchema = new mongoose.Schema(
  {
    label:         { type: String, required: true, trim: true, maxlength: 16 },
    minPercentage: { type: Number, required: true, min: 0, max: 100 },
    gradePoint:    { type: Number, default: 0, min: 0, max: 10 },
  },
  { _id: false }
);

const subjectBreakdownSchema = new mongoose.Schema(
  {
    subjectId:             { type: mongoose.Schema.Types.ObjectId, ref: 'Subject', default: null },
    subjectName:           { type: String, trim: true, default: 'General', maxlength: 120 },
    subjectCode:           { type: String, trim: true, default: '', maxlength: 32 },
    sourceType:            { type: String, enum: Object.values(RESULT_SOURCE_TYPES), default: RESULT_SOURCE_TYPES.ASSESSMENT },
    sourceId:              { type: mongoose.Schema.Types.ObjectId, default: null },
    sourceTitle:           { type: String, trim: true, default: '', maxlength: 200 },
    evaluationId:          { type: mongoose.Schema.Types.ObjectId, ref: 'AssessmentEvaluation', default: null },
    attemptId:             { type: mongoose.Schema.Types.ObjectId, default: null },
    obtainedMarks:         { type: Number, default: 0 },
    maximumMarks:          { type: Number, default: 0, min: 0 },
    negativeMarksDeducted: { type: Number, default: 0, min: 0 },
    percentage:            { type: Number, default: 0, min: -100, max: 100 },
    passed:                { type: Boolean, default: false },
    grade:                 { type: String, trim: true, default: '', maxlength: 16 },
    gradePoint:            { type: Number, default: 0, min: 0, max: 10 },
    isPendingEvaluation:   { type: Boolean, default: false },
    evaluationStatus:      { type: String, trim: true, default: 'evaluated', maxlength: 40 },
    feedback:              { type: String, trim: true, default: '', maxlength: 1000 },
  },
  { _id: false }
);

const resultPolicySnapshotSchema = new mongoose.Schema(
  {
    gradeScaleName:  { type: String, trim: true, default: 'Standard Scale', maxlength: 80 },
    gradeScale:      { type: [gradeBandSchema], default: () => DEFAULT_GRADE_SCALE.map((g) => ({ ...g })) },
    passPercentage:  { type: Number, default: 40, min: 0, max: 100 },
    passingMarks:    { type: Number, default: null, min: 0 },
    roundingMode:    { type: String, enum: Object.values(ROUNDING_MODES), default: ROUNDING_MODES.HALF_UP },
    roundDecimals:   { type: Number, default: 2, min: 0, max: 4 },
    rankEnabled:     { type: Boolean, default: false },
    allowProvisional: { type: Boolean, default: false },
  },
  { _id: false }
);

const resultSchema = new mongoose.Schema(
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
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    sourceType: {
      type: String,
      required: true,
      enum: Object.values(RESULT_SOURCE_TYPES),
      immutable: true,
    },
    sourceKey: {
      type: String,
      required: [true, 'Unique sourceKey is required'],
      trim: true,
      maxlength: 180,
      immutable: true,
    },
    title: {
      type: String,
      required: [true, 'Result title is required'],
      trim: true,
      maxlength: 200,
    },
    assessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assessment',
      default: null,
      immutable: true,
    },
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Quiz',
      default: null,
      immutable: true,
    },
    evaluationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentEvaluation',
      default: null,
    },
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    termCode: {
      type: String,
      trim: true,
      default: '',
      maxlength: 60,
    },
    subjectBreakdowns: { type: [subjectBreakdownSchema], default: [] },
    obtainedMarks:         { type: Number, default: 0 },
    maximumMarks:          { type: Number, required: true, min: 0 },
    negativeMarksDeducted: { type: Number, default: 0, min: 0 },
    percentage:            { type: Number, default: 0, min: -100, max: 100 },
    passed:                { type: Boolean, default: false },
    grade:                 { type: String, trim: true, default: '', maxlength: 16 },
    gradePoint:            { type: Number, default: 0, min: 0, max: 10 },
    rank:                  { type: Number, default: null, min: 1 },
    cohortSize:            { type: Number, default: 0, min: 0 },
    isProvisional:         { type: Boolean, default: false },
    completionState: {
      type: String,
      required: true,
      enum: Object.values(RESULT_COMPLETION_STATES),
      default: RESULT_COMPLETION_STATES.COMPLETE,
    },
    missingEvaluationCount: { type: Number, default: 0, min: 0 },
    teacherFeedback:        { type: String, trim: true, default: '', maxlength: 2000 },
    policySnapshot:         { type: resultPolicySnapshotSchema, default: () => ({}) },
    status: {
      type: String,
      required: true,
      enum: Object.values(RESULT_STATUSES),
      default: RESULT_STATUSES.DRAFT,
    },
    currentVersion: { type: Number, default: 1, min: 1 },
    correctionCount: { type: Number, default: 0, min: 0 },
    finalizedAt:    { type: Date, default: null },
    finalizedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    publishedAt:    { type: Date, default: null },
    publishedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    unpublishedAt:  { type: Date, default: null },
    unpublishedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    lastCorrectedAt: { type: Date, default: null },
    lastCorrectedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    archivedAt:     { type: Date, default: null },
    archivedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'results',
  }
);

resultSchema.index({ instituteId: 1, sourceKey: 1 }, { unique: true, name: 'idx_res_source_key_unique' });
resultSchema.index({ instituteId: 1, status: 1, academicSessionId: 1, batchId: 1 }, { name: 'idx_res_scope_status' });
resultSchema.index({ instituteId: 1, studentId: 1, status: 1, publishedAt: -1 }, { name: 'idx_res_student_pub' });
resultSchema.index({ instituteId: 1, assessmentId: 1, studentId: 1 }, { sparse: true, name: 'idx_res_assessment_stu' });
resultSchema.index({ instituteId: 1, quizId: 1, studentId: 1 }, { sparse: true, name: 'idx_res_quiz_stu' });
resultSchema.index({ instituteId: 1, batchId: 1, subjectId: 1, status: 1 }, { name: 'idx_res_batch_subj' });

resultSchema.plugin(tenantScope);

const Result = mongoose.model('Result', resultSchema);

module.exports = Result;
module.exports.RESULT_SOURCE_TYPES = RESULT_SOURCE_TYPES;
module.exports.RESULT_STATUSES = RESULT_STATUSES;
module.exports.RESULT_COMPLETION_STATES = RESULT_COMPLETION_STATES;
module.exports.ROUNDING_MODES = ROUNDING_MODES;
module.exports.STUDENT_VISIBLE_RESULT_STATUSES = STUDENT_VISIBLE_RESULT_STATUSES;
module.exports.DEFAULT_GRADE_SCALE = DEFAULT_GRADE_SCALE;
