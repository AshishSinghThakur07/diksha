// server/src/models/PaymentRefund.js
// Tenant-scoped Manual Payment Refund Workflow Model with Maker-Checker Governance (Module 37).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const REFUND_STATUSES = Object.freeze({
  REQUESTED: 'requested',
  APPROVED:  'approved',
  REJECTED:  'rejected',
  PROCESSED: 'processed',
});

const REFUND_METHODS = Object.freeze([
  'cash',
  'upi',
  'bank_transfer',
  'cheque',
  'adjustment',
]);

const reversedInstallmentSchema = new mongoose.Schema(
  {
    installmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'FeeInstallment', required: true },
    amountMinor:   { type: Number, required: true, min: 1, validate: { validator: Number.isInteger } },
  },
  { _id: false }
);

const paymentRefundSchema = new mongoose.Schema(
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
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment',
      required: [true, 'Payment ID is required'],
      immutable: true,
    },
    studentFeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentFee',
      required: [true, 'Student fee ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: [1, 'Refund amount must be positive in minor units'],
      validate: {
        validator: Number.isInteger,
        message: 'Refund amount must be an integer in minor units',
      },
      immutable: true,
    },
    refundMethod: {
      type: String,
      required: true,
      enum: REFUND_METHODS,
      default: 'bank_transfer',
    },
    reason: {
      type: String,
      required: [true, 'Refund reason is required'],
      trim: true,
      minlength: [5, 'Refund reason must be at least 5 characters'],
      maxlength: 500,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(REFUND_STATUSES),
      default: REFUND_STATUSES.REQUESTED,
    },
    requestedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    approvedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt:   { type: Date, default: null },
    rejectedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt:   { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    processedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    processedAt:  { type: Date, default: null },
    refundReference: { type: String, trim: true, default: '', maxlength: 100 },
    refundedAt:   { type: Date, default: null },
    manualRecordNotice: {
      type: String,
      default: 'Manually recorded refund entry; does not prove automated bank/gateway transfer.',
      maxlength: 250,
    },
    reversedAllocations: {
      type: [reversedInstallmentSchema],
      default: [],
    },
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 180,
    },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'payment_refunds',
  }
);

paymentRefundSchema.index(
  { instituteId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    name: 'idx_payment_refund_idempotency',
  }
);
paymentRefundSchema.index(
  { instituteId: 1, paymentId: 1, status: 1 },
  { name: 'idx_payment_refund_payment_status' }
);
paymentRefundSchema.index(
  { instituteId: 1, status: 1, createdAt: -1 },
  { name: 'idx_payment_refund_status_date' }
);

paymentRefundSchema.plugin(tenantScope);

const PaymentRefund = mongoose.model('PaymentRefund', paymentRefundSchema);

module.exports = PaymentRefund;
module.exports.REFUND_STATUSES = REFUND_STATUSES;
module.exports.REFUND_METHODS = REFUND_METHODS;
