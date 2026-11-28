// server/src/models/NotificationPreference.js
// User Notification Preferences schema (Module 25).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const notificationPreferenceSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    channels: {
      inApp: { type: Boolean, default: true },
      push:  { type: Boolean, default: true },
      email: { type: Boolean, default: true },
    },
    categories: {
      announcement:   { type: Boolean, default: true },
      assignment:     { type: Boolean, default: true },
      assessment:     { type: Boolean, default: true },
      study_material: { type: Boolean, default: true },
      attendance:     { type: Boolean, default: true },
      system:         { type: Boolean, default: true },
    },
    quietHours: {
      enabled:  { type: Boolean, default: false },
      start:    { type: String, default: '22:00', trim: true },
      end:      { type: String, default: '07:00', trim: true },
      timezone: { type: String, default: 'Asia/Kolkata', trim: true },
    },
  },
  {
    timestamps: true,
    collection: 'notification_preferences',
  }
);

notificationPreferenceSchema.index({ instituteId: 1, userId: 1 }, { unique: true, name: 'idx_notif_pref_user' });

notificationPreferenceSchema.plugin(tenantScope);

const NotificationPreference = mongoose.model('NotificationPreference', notificationPreferenceSchema);

module.exports = NotificationPreference;
