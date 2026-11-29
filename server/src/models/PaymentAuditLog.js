// server/src/models/PaymentAuditLog.js
// Tenant-scoped Append-Only Financial Audit Trail for Payment Lifecycle Operations (Module 37).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const PAYMENT_AUDIT_ACTIONS = Object.freeze({
  PAYMENT_RECORDED:     'PAYMENT_RECORDED',
  PAYMENT_CONFIRMED:    'PAYMENT_CONFIRMED',
  PAYMENT_REJECTED:     'PAYMENT_REJECTED',
  PAYMENT_REVERSED:     'PAYMENT_REVERSED',
  CORRECTION_REQUESTED: 'CORRECTION_REQUESTED',
  CORRECTION_APPROVED:  'CORRECTION_APPROVED',
  CORRECTION_REJECTED:  'CORRECTION_REJECTED',
  REFUND_REQUESTED:     'REFUND_REQUESTED',
  REFUND_APPROVED:      'REFUND_APPROVED',
  REFUND_REJECTED:      'REFUND_REJECTED',
  REFUND_PROCESSED:     'REFUND_PROCESSED',
  RECEIPT_REPRINTED:    'RECEIPT_REPRINTED',
});

const paymentAuditLogSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: true,
      immutable: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    action: {
      type: String,
      required: true,
      enum: Object.values(PAYMENT_AUDIT_ACTIONS),
      immutable: true,
    },
    beforeSnapshot: { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
    afterSnapshot:  { type: mongoose.Schema.Types.Mixed, default: null, immutable: true },
    reason:         { type: String, trim: true, default: '', maxlength: 500, immutable: true },
    occurredAt:     { type: Date, required: true, default: () => new Date(), immutable: true },
  },
  {
    timestamps: false,
    collection: 'payment_audit_logs',
  }
);

paymentAuditLogSchema.index(
  { instituteId: 1, paymentId: 1, occurredAt: -1 },
  { name: 'idx_payment_audit_history' }
);

paymentAuditLogSchema.plugin(tenantScope);

const PaymentAuditLog = mongoose.model('PaymentAuditLog', paymentAuditLogSchema);

module.exports = PaymentAuditLog;
module.exports.PAYMENT_AUDIT_ACTIONS = PAYMENT_AUDIT_ACTIONS;
