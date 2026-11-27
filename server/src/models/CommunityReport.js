// server/src/models/CommunityReport.js
// Community content moderation reports queue (Module 20).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const REPORT_TARGET_TYPES = Object.freeze(['post', 'comment']);

const REPORT_REASONS = Object.freeze([
  'spam',
  'harassment',
  'inappropriate_content',
  'misleading_information',
  'academic_misconduct',
  'other',
]);

const REPORT_STATUS = Object.freeze({
  PENDING:         'pending',
  DISMISSED:       'dismissed',
  CONTENT_REMOVED: 'content_removed',
  AUTHOR_WARNED:   'author_warned',
});

const communityReportSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    communityId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Community',
      required: true,
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: true,
      immutable: true,
    },
    targetType: {
      type: String,
      enum: REPORT_TARGET_TYPES,
      required: true,
      immutable: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },
    targetAuthorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    targetSnippet: {
      type: String,
      trim: true,
      default: '',
      maxlength: 300,
    },
    reporterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    reason: {
      type: String,
      enum: REPORT_REASONS,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Report description cannot exceed 1000 characters'],
    },
    status: {
      type: String,
      enum: Object.values(REPORT_STATUS),
      default: REPORT_STATUS.PENDING,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    resolutionNote: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
  },
  {
    timestamps: true,
    collection: 'community_reports',
  }
);

communityReportSchema.index(
  { instituteId: 1, reporterId: 1, targetType: 1, targetId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: REPORT_STATUS.PENDING },
    name: 'idx_comm_report_unique_pending',
  }
);
communityReportSchema.index(
  { instituteId: 1, communityId: 1, status: 1, createdAt: -1 },
  { name: 'idx_comm_report_queue' }
);

communityReportSchema.plugin(tenantScope);

const CommunityReport = mongoose.model('CommunityReport', communityReportSchema);

module.exports = CommunityReport;
module.exports.REPORT_TARGET_TYPES = REPORT_TARGET_TYPES;
module.exports.REPORT_REASONS = REPORT_REASONS;
module.exports.REPORT_STATUS = REPORT_STATUS;
