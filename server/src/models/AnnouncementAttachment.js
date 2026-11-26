// server/src/models/AnnouncementAttachment.js
// Tenant-scoped private attachment storage model for Announcements (Module 19).
// Supports local MongoDB binary storage (default, zero external keys) and optional Cloudinary signed assets.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const ATTACHMENT_STORAGE_PROVIDERS = Object.freeze(['mongodb', 'cloudinary']);

const announcementAttachmentSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    announcementId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Announcement',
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
    storageProvider: {
      type: String,
      enum: ATTACHMENT_STORAGE_PROVIDERS,
      default: 'mongodb',
    },
    binaryData: {
      type: Buffer,
      default: null,
      select: false,
    },
    cloudinaryPublicId: {
      type: String,
      default: null,
      select: false,
    },
    cloudinaryResourceType: {
      type: String,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    collection: 'announcement_attachments',
  }
);

announcementAttachmentSchema.index(
  { instituteId: 1, announcementId: 1, createdAt: 1 },
  { name: 'idx_ann_attachment_lookup' }
);

announcementAttachmentSchema.plugin(tenantScope);

const AnnouncementAttachment = mongoose.model('AnnouncementAttachment', announcementAttachmentSchema);

module.exports = AnnouncementAttachment;
module.exports.ATTACHMENT_STORAGE_PROVIDERS = ATTACHMENT_STORAGE_PROVIDERS;
