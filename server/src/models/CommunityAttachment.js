// server/src/models/CommunityAttachment.js
// Private, tenant- and community-scoped binary storage for Batch Community posts (Module 20).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const communityAttachmentSchema = new mongoose.Schema(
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
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    extension: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 16,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: 5 * 1024 * 1024,
    },
    checksumSha256: {
      type: String,
      required: true,
    },
    binaryData: {
      type: Buffer,
      required: true,
      select: false,
    },
  },
  {
    timestamps: true,
    collection: 'community_attachments',
  }
);

communityAttachmentSchema.index(
  { instituteId: 1, postId: 1, createdAt: 1 },
  { name: 'idx_comm_attachment_post' }
);

communityAttachmentSchema.plugin(tenantScope);

const CommunityAttachment = mongoose.model('CommunityAttachment', communityAttachmentSchema);

module.exports = CommunityAttachment;
