// server/src/models/Announcement.js
// Centralized multi-tenant Announcement schema for DIKSHA (Module 19).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const ANNOUNCEMENT_STATUS = Object.freeze({
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  EXPIRED:   'expired',
  ARCHIVED:  'archived',
});

const ANNOUNCEMENT_PRIORITY = Object.freeze({
  LOW:    'low',
  NORMAL: 'normal',
  HIGH:   'high',
  URGENT: 'urgent',
});

const AUDIENCE_TYPE = Object.freeze({
  INSTITUTE:        'institute',
  ROLES:            'roles',
  BATCHES:          'batches',
  ACADEMIC_SESSION: 'academic_session',
  INDIVIDUAL:       'individual',
});

const DEFAULT_ANNOUNCEMENT_CATEGORIES = Object.freeze([
  'General Notice',
  'Academic Update',
  'Examination Notice',
  'Holiday Notice',
  'Fee Reminder',
  'Event Announcement',
  'Urgent Notice',
  'Batch Update',
]);

const attachmentRefSchema = new mongoose.Schema(
  {
    attachmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'AnnouncementAttachment', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    mimeType:     { type: String, required: true, trim: true, maxlength: 120 },
    sizeBytes:    { type: Number, required: true, min: 1 },
    uploadedAt:   { type: Date, default: () => new Date() },
  },
  { _id: false }
);

const announcementSchema = new mongoose.Schema(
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
    title: {
      type: String,
      required: [true, 'Announcement title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [600, 'Description cannot exceed 600 characters'],
    },
    content: {
      type: String,
      required: [true, 'Announcement content is required'],
      trim: true,
      minlength: [3, 'Content must be at least 3 characters'],
      maxlength: [10000, 'Content cannot exceed 10000 characters'],
    },
    category: {
      type: String,
      required: [true, 'Announcement category is required'],
      trim: true,
      maxlength: [80, 'Category cannot exceed 80 characters'],
      default: 'General Notice',
    },
    priority: {
      type: String,
      enum: Object.values(ANNOUNCEMENT_PRIORITY),
      default: ANNOUNCEMENT_PRIORITY.NORMAL,
    },

    audienceType: {
      type: String,
      enum: Object.values(AUDIENCE_TYPE),
      required: [true, 'Target audience type is required'],
      default: AUDIENCE_TYPE.INSTITUTE,
    },
    targetRoles: {
      type: [String],
      default: [],
    },
    targetBatchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
    },
    targetUserIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },

    attachments: {
      type: [attachmentRefSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= 10,
        message: 'An announcement cannot exceed 10 attachments.',
      },
    },

    status: {
      type: String,
      enum: Object.values(ANNOUNCEMENT_STATUS),
      default: ANNOUNCEMENT_STATUS.DRAFT,
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    pinnedAt: {
      type: Date,
      default: null,
    },
    requiresAcknowledgement: {
      type: Boolean,
      default: false,
    },

    scheduledAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    expiresAt:   { type: Date, default: null },
    expiredAt:   { type: Date, default: null },
    archivedAt:  { type: Date, default: null },
    archivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'announcements',
  }
);

announcementSchema.index(
  { instituteId: 1, status: 1, archivedAt: 1, isPinned: -1, publishedAt: -1 },
  { name: 'idx_ann_institute_feed' }
);
announcementSchema.index(
  { instituteId: 1, status: 1, scheduledAt: 1 },
  { name: 'idx_ann_scheduled_due' }
);
announcementSchema.index(
  { instituteId: 1, status: 1, expiresAt: 1 },
  { name: 'idx_ann_expires_due' }
);
announcementSchema.index(
  { instituteId: 1, targetBatchIds: 1, status: 1 },
  { name: 'idx_ann_target_batches' }
);
announcementSchema.index(
  { instituteId: 1, createdBy: 1, archivedAt: 1, createdAt: -1 },
  { name: 'idx_ann_creator_list' }
);

announcementSchema.pre('validate', function enforceAnnouncementInvariants() {
  if (this.status === ANNOUNCEMENT_STATUS.SCHEDULED && !this.scheduledAt) {
    this.invalidate('scheduledAt', 'Scheduled announcements require a scheduledAt timestamp.');
  }
  if (this.expiresAt) {
    const startRef = this.scheduledAt || this.publishedAt;
    if (startRef && new Date(this.expiresAt).getTime() <= new Date(startRef).getTime()) {
      this.invalidate('expiresAt', 'Expiry date must be later than publish/schedule date.');
    }
  }
  if (this.audienceType === AUDIENCE_TYPE.ROLES && (!this.targetRoles || !this.targetRoles.length)) {
    this.invalidate('targetRoles', 'Select at least one target role.');
  }
  if (this.audienceType === AUDIENCE_TYPE.BATCHES && (!this.targetBatchIds || !this.targetBatchIds.length)) {
    this.invalidate('targetBatchIds', 'Select at least one target batch.');
  }
  if (this.audienceType === AUDIENCE_TYPE.INDIVIDUAL && (!this.targetUserIds || !this.targetUserIds.length)) {
    this.invalidate('targetUserIds', 'Select at least one target user.');
  }
  if (this.audienceType === AUDIENCE_TYPE.ACADEMIC_SESSION && !this.academicSessionId) {
    this.invalidate('academicSessionId', 'Select an academic session.');
  }
});

announcementSchema.plugin(tenantScope);

const Announcement = mongoose.model('Announcement', announcementSchema);

module.exports = Announcement;
module.exports.ANNOUNCEMENT_STATUS = ANNOUNCEMENT_STATUS;
module.exports.ANNOUNCEMENT_PRIORITY = ANNOUNCEMENT_PRIORITY;
module.exports.AUDIENCE_TYPE = AUDIENCE_TYPE;
module.exports.DEFAULT_ANNOUNCEMENT_CATEGORIES = DEFAULT_ANNOUNCEMENT_CATEGORIES;
