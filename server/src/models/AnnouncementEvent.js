// server/src/models/AnnouncementEvent.js
// Append-only modification & publishing history for Announcements (Module 19).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');

const ANNOUNCEMENT_EVENT_TYPES = Object.freeze([
  'CREATED',
  'UPDATED',
  'PUBLISHED',
  'SCHEDULED',
  'EXPIRED',
  'ARCHIVED',
  'DELETED',
  'PINNED',
  'UNPINNED',
  'ATTACHMENT_ADDED',
  'ATTACHMENT_REMOVED',
]);

const announcementEventSchema = new mongoose.Schema(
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
    type: {
      type: String,
      enum: ANNOUNCEMENT_EVENT_TYPES,
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      default: 'system',
    },
    previousStatus: { type: String, default: null },
    nextStatus:     { type: String, default: null },
    changedFields:  { type: [String], default: [] },
    note:           { type: String, trim: true, default: '', maxlength: 300 },
    meta:           { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  {
    timestamps: true,
    collection: 'announcement_events',
  }
);

announcementEventSchema.index(
  { instituteId: 1, announcementId: 1, createdAt: -1 },
  { name: 'idx_ann_event_ann_time' }
);

announcementEventSchema.plugin(tenantScope);
announcementEventSchema.plugin(appendOnly);

const AnnouncementEvent = mongoose.model('AnnouncementEvent', announcementEventSchema);

module.exports = AnnouncementEvent;
module.exports.ANNOUNCEMENT_EVENT_TYPES = ANNOUNCEMENT_EVENT_TYPES;
