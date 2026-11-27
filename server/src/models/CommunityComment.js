// server/src/models/CommunityComment.js
// Comments & 1-level controlled replies on CommunityPosts (Module 20).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const COMMENT_STATUS = Object.freeze({
  ACTIVE:  'active',
  REMOVED: 'removed',
});

const communityCommentSchema = new mongoose.Schema(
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
    postId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommunityPost',
      required: true,
      immutable: true,
    },
    authorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    authorRole: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    // Null for top-level comments; non-null ONLY referencing a top-level comment on the same post (max 1-level nesting).
    parentCommentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CommunityComment',
      default: null,
      immutable: true,
    },
    content: {
      type: String,
      required: [true, 'Comment content is required'],
      trim: true,
      minlength: [1, 'Comment cannot be empty'],
      maxlength: [4000, 'Comment cannot exceed 4000 characters'],
    },
    status: {
      type: String,
      enum: Object.values(COMMENT_STATUS),
      default: COMMENT_STATUS.ACTIVE,
    },
    editedAt: { type: Date, default: null },
    replyCount: { type: Number, default: 0, min: 0 },
    reactionCounts: {
      like:      { type: Number, default: 0, min: 0 },
      helpful:   { type: Number, default: 0, min: 0 },
      celebrate: { type: Number, default: 0, min: 0 },
    },
    removedAt:     { type: Date, default: null },
    removedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    removalReason: { type: String, trim: true, default: '', maxlength: 500 },
    clientRequestId: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'community_comments',
  }
);

communityCommentSchema.index(
  { instituteId: 1, postId: 1, parentCommentId: 1, status: 1, createdAt: 1 },
  { name: 'idx_comm_comment_thread' }
);
communityCommentSchema.index(
  { instituteId: 1, communityId: 1, authorId: 1, createdAt: -1 },
  { name: 'idx_comm_comment_author' }
);
communityCommentSchema.index(
  { instituteId: 1, postId: 1, authorId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string', $gt: '' } },
    name: 'idx_comm_comment_idempotency',
  }
);

communityCommentSchema.plugin(tenantScope);

const CommunityComment = mongoose.model('CommunityComment', communityCommentSchema);

module.exports = CommunityComment;
module.exports.COMMENT_STATUS = COMMENT_STATUS;
