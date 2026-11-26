// server/src/models/AnnouncementReceipt.js
// Scalable per-user read & acknowledgement tracking collection for Announcements (Module 19).
// Prevents unbounded embedded arrays in Announcement documents and enforces unique receipt per user.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const RECEIPT_STATUS = Object.freeze({
  VIEWED:       'viewed',
  ACKNOWLEDGED: 'acknowledged',
});

const announcementReceiptSchema = new mongoose.Schema(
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
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: Object.values(RECEIPT_STATUS),
      required: true,
      default: RECEIPT_STATUS.VIEWED,
    },
    readAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
    acknowledgedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: 'announcement_receipts',
  }
);

announcementReceiptSchema.index(
  { instituteId: 1, announcementId: 1, userId: 1 },
  { unique: true, name: 'idx_ann_receipt_unique' }
);
announcementReceiptSchema.index(
  { instituteId: 1, announcementId: 1, status: 1 },
  { name: 'idx_ann_receipt_ann_status' }
);
announcementReceiptSchema.index(
  { instituteId: 1, userId: 1, status: 1 },
  { name: 'idx_ann_receipt_user_status' }
);

announcementReceiptSchema.plugin(tenantScope);

const AnnouncementReceipt = mongoose.model('AnnouncementReceipt', announcementReceiptSchema);

module.exports = AnnouncementReceipt;
module.exports.RECEIPT_STATUS = RECEIPT_STATUS;
