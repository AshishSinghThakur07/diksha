// server/src/models/Notification.js
// Centralized tenant-scoped Notification schema (Module 25).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const NOTIFICATION_CATEGORY = Object.freeze({
  ANNOUNCEMENT:   'announcement',
  ASSIGNMENT:     'assignment',
  ASSESSMENT:     'assessment',
  STUDY_MATERIAL: 'study_material',
  ATTENDANCE:     'attendance',
  SYSTEM:         'system',
});

const NOTIFICATION_PRIORITY = Object.freeze({
  LOW:    'low',
  NORMAL: 'normal',
  URGENT: 'urgent',
});

const NOTIFICATION_CHANNEL = Object.freeze({
  IN_APP: 'in_app',
  PUSH:   'push',
  EMAIL:  'email',
});

const notificationSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    recipientUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Recipient User ID is required'],
      index: true,
    },
    senderUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: Object.values(NOTIFICATION_CATEGORY),
      default: NOTIFICATION_CATEGORY.SYSTEM,
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Notification title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required'],
      trim: true,
      maxlength: [2000, 'Message cannot exceed 2000 characters'],
    },
    priority: {
      type: String,
      enum: Object.values(NOTIFICATION_PRIORITY),
      default: NOTIFICATION_PRIORITY.NORMAL,
    },
    link: {
      type: String,
      default: null,
      trim: true,
      maxlength: [500, 'Link cannot exceed 500 characters'],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    channels: {
      type: [{
        type: String,
        enum: Object.values(NOTIFICATION_CHANNEL),
      }],
      default: [NOTIFICATION_CHANNEL.IN_APP],
    },
    read: {
      type: Boolean,
      default: false,
      index: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
    archived: {
      type: Boolean,
      default: false,
      index: true,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
    expiresAt: {
      type: Date,
      default: null,
      index: true,
    },
    clientRequestId: {
      type: String,
      default: null,
      trim: true,
      maxlength: [120, 'clientRequestId cannot exceed 120 characters'],
    },
  },
  {
    timestamps: true,
    collection: 'notifications',
  }
);

notificationSchema.index({ instituteId: 1, recipientUserId: 1, read: 1, createdAt: -1 }, { name: 'idx_notif_user_unread' });
notificationSchema.index({ instituteId: 1, recipientUserId: 1, category: 1, createdAt: -1 }, { name: 'idx_notif_user_cat' });
notificationSchema.index({ instituteId: 1, recipientUserId: 1, archived: 1, createdAt: -1 }, { name: 'idx_notif_user_archived' });
notificationSchema.index(
  { instituteId: 1, recipientUserId: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_notif_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

notificationSchema.plugin(tenantScope);

const Notification = mongoose.model('Notification', notificationSchema);

module.exports = Notification;
module.exports.NOTIFICATION_CATEGORY = NOTIFICATION_CATEGORY;
module.exports.NOTIFICATION_PRIORITY = NOTIFICATION_PRIORITY;
module.exports.NOTIFICATION_CHANNEL = NOTIFICATION_CHANNEL;
