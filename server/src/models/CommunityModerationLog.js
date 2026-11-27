// server/src/models/CommunityModerationLog.js
// Append-only moderation, rules, and warning audit log for Batch Communities (Module 20).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');

const MODERATION_ACTIONS = Object.freeze([
  'COMMUNITY_CREATED',
  'SETTINGS_UPDATED',
  'RULES_UPDATED',
  'COMMUNITY_LOCKED',
  'COMMUNITY_UNLOCKED',
  'COMMUNITY_STATUS_CHANGED',
  'POST_PINNED',
  'POST_UNPINNED',
  'POST_LOCKED',
  'POST_UNLOCKED',
  'POST_REMOVED',
  'COMMENT_REMOVED',
  'REPORT_SUBMITTED',
  'REPORT_DISMISSED',
  'REPORT_CONTENT_REMOVED',
  'USER_WARNED',
  'ATTACHMENT_REMOVED',
]);

const communityModerationLogSchema = new mongoose.Schema(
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
      enum: ['community', 'post', 'comment', 'report', 'user', 'attachment'],
      required: true,
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    targetUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    action: {
      type: String,
      enum: MODERATION_ACTIONS,
      required: true,
    },
    reason: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    moderatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    moderatorRole: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    meta: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    collection: 'community_moderation_logs',
  }
);

communityModerationLogSchema.index(
  { instituteId: 1, communityId: 1, createdAt: -1 },
  { name: 'idx_comm_modlog_time' }
);
communityModerationLogSchema.index(
  { instituteId: 1, communityId: 1, targetUserId: 1, action: 1 },
  { name: 'idx_comm_modlog_warnings' }
);

communityModerationLogSchema.plugin(tenantScope);
communityModerationLogSchema.plugin(appendOnly);

const CommunityModerationLog = mongoose.model('CommunityModerationLog', communityModerationLogSchema);

module.exports = CommunityModerationLog;
module.exports.MODERATION_ACTIONS = MODERATION_ACTIONS;
