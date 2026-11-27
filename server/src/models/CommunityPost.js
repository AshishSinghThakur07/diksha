// server/src/models/CommunityPost.js
// Tenant- and batch-scoped discussion posts inside DIKSHA Batch Communities (Module 20).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const POST_STATUS = Object.freeze({
  ACTIVE:   'active',
  REMOVED:  'removed',
  ARCHIVED: 'archived',
});

const REACTION_TYPES = Object.freeze(['like', 'helpful', 'celebrate']);

const postAttachmentRefSchema = new mongoose.Schema(
  {
    attachmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'CommunityAttachment', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType:     { type: String, required: true, trim: true, maxlength: 120 },
    sizeBytes:    { type: Number, required: true, min: 1 },
    uploadedAt:   { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const editHistoryEntrySchema = new mongoose.Schema(
  {
    editedAt:               { type: Date, required: true, default: () => new Date() },
    editedBy:               { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    previousTitle:          { type: String, trim: true, default: '', maxlength: 200 },
    previousContentSnippet: { type: String, trim: true, default: '', maxlength: 500 },
  },
  { _id: false }
);

const reactionCountsSchema = new mongoose.Schema(
  {
    like:      { type: Number, default: 0, min: 0 },
    helpful:   { type: Number, default: 0, min: 0 },
    celebrate: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const communityPostSchema = new mongoose.Schema(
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
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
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
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [200, 'Post title cannot exceed 200 characters'],
    },
    content: {
      type: String,
      required: [true, 'Post content is required'],
      trim: true,
      minlength: [1, 'Post content cannot be empty'],
      maxlength: [8000, 'Post content cannot exceed 8000 characters'],
    },
    postType: {
      type: String,
      required: true,
      trim: true,
      maxlength: [80, 'Post type cannot exceed 80 characters'],
      default: 'General Discussion',
    },
    attachments: {
      type: [postAttachmentRefSchema],
      default: [],
      validate: { validator: (v) => v.length <= 5, message: 'A post cannot exceed 5 attachments.' },
    },
    status: {
      type: String,
      enum: Object.values(POST_STATUS),
      default: POST_STATUS.ACTIVE,
    },
    isPinned:    { type: Boolean, default: false },
    pinnedAt:    { type: Date, default: null },
    pinnedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    isLocked:    { type: Boolean, default: false },
    lockedAt:    { type: Date, default: null },
    lockedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    editedAt:    { type: Date, default: null },
    editHistory: {
      type: [editHistoryEntrySchema],
      default: [],
      validate: { validator: (v) => v.length <= 15, message: 'Edit history cannot exceed 15 entries.' },
    },
    commentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    reactionCounts: {
      type: reactionCountsSchema,
      default: () => ({}),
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
    collection: 'community_posts',
  }
);

communityPostSchema.index(
  { instituteId: 1, communityId: 1, status: 1, isPinned: -1, createdAt: -1 },
  { name: 'idx_comm_post_feed' }
);
communityPostSchema.index(
  { instituteId: 1, communityId: 1, postType: 1, status: 1, createdAt: -1 },
  { name: 'idx_comm_post_type' }
);
communityPostSchema.index(
  { instituteId: 1, batchId: 1, authorId: 1, createdAt: -1 },
  { name: 'idx_comm_post_author' }
);
communityPostSchema.index(
  { instituteId: 1, authorId: 1, clientRequestId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientRequestId: { $type: 'string', $gt: '' } },
    name: 'idx_comm_post_idempotency',
  }
);

communityPostSchema.pre('validate', function enforcePostRules() {
  if (this.isPinned && !this.pinnedAt) {
    this.pinnedAt = new Date();
  }
  if (!this.isPinned) {
    this.pinnedAt = null;
  }
  if (this.editHistory && this.editHistory.length > 15) {
    this.editHistory = this.editHistory.slice(-15);
  }
});

communityPostSchema.plugin(tenantScope);

const CommunityPost = mongoose.model('CommunityPost', communityPostSchema);

module.exports = CommunityPost;
module.exports.POST_STATUS = POST_STATUS;
module.exports.REACTION_TYPES = REACTION_TYPES;
