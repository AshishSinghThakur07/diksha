// server/src/models/ResultAuditHistory.js
// Immutable, append-only Audit Trail for Official Academic Results (Module 33).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const AppError = require('../utils/AppError');

const RESULT_AUDIT_ACTIONS = Object.freeze({
  GENERATED:            'generated',
  RECALCULATED:         'recalculated',
  SUBMITTED_FOR_REVIEW: 'submitted_for_review',
  RETURNED_TO_DRAFT:    'returned_to_draft',
  FINALIZED:            'finalized',
  PUBLISHED:            'published',
  UNPUBLISHED:          'unpublished',
  CORRECTED:            'corrected',
  ARCHIVED:             'archived',
  EXPORTED:             'exported',
});

const metricsSnapshotSchema = new mongoose.Schema(
  {
    obtainedMarks:   { type: Number, default: 0 },
    maximumMarks:    { type: Number, default: 0 },
    percentage:      { type: Number, default: 0 },
    passed:          { type: Boolean, default: false },
    grade:           { type: String, trim: true, default: '', maxlength: 16 },
    rank:            { type: Number, default: null },
    isProvisional:   { type: Boolean, default: false },
    teacherFeedback: { type: String, trim: true, default: '', maxlength: 2000 },
  },
  { _id: false }
);

const resultAuditHistorySchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    resultId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Result',
      required: [true, 'Result ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    version: {
      type: Number,
      required: true,
      min: 1,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      enum: Object.values(RESULT_AUDIT_ACTIONS),
      immutable: true,
    },
    previousStatus: { type: String, trim: true, default: null, immutable: true },
    nextStatus:     { type: String, trim: true, required: true, immutable: true },
    previousMetrics: { type: metricsSnapshotSchema, default: null, immutable: true },
    nextMetrics:     { type: metricsSnapshotSchema, default: null, immutable: true },
    reason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
      immutable: true,
    },
    actorId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, immutable: true },
    actorRole:  { type: String, trim: true, default: 'system', maxlength: 40, immutable: true },
    actorName:  { type: String, trim: true, default: 'system', maxlength: 120, immutable: true },
    occurredAt: { type: Date, required: true, default: () => new Date(), immutable: true },
  },
  {
    timestamps: false,
    collection: 'result_audit_histories',
  }
);

resultAuditHistorySchema.index({ instituteId: 1, resultId: 1, version: -1 }, { name: 'idx_raudit_res_ver' });
resultAuditHistorySchema.index({ instituteId: 1, studentId: 1, occurredAt: -1 }, { name: 'idx_raudit_stu_time' });

// Immutability guard: audit history records are strictly append-only
const rejectMutation = function rejectAuditMutation() {
  throw AppError.forbidden('Result audit history records are immutable and cannot be modified or deleted.');
};
resultAuditHistorySchema.pre('updateOne', rejectMutation);
resultAuditHistorySchema.pre('updateMany', rejectMutation);
resultAuditHistorySchema.pre('findOneAndUpdate', rejectMutation);
resultAuditHistorySchema.pre('deleteOne', rejectMutation);
resultAuditHistorySchema.pre('deleteMany', rejectMutation);
resultAuditHistorySchema.pre('findOneAndDelete', rejectMutation);

resultAuditHistorySchema.plugin(tenantScope);

const ResultAuditHistory = mongoose.model('ResultAuditHistory', resultAuditHistorySchema);

module.exports = ResultAuditHistory;
module.exports.RESULT_AUDIT_ACTIONS = RESULT_AUDIT_ACTIONS;
