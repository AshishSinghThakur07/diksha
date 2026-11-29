// server/src/models/PaymentCorrection.js
// Tenant-scoped Maker-Checker Correction Request Model Preserving Immutable Financial History (Module 37).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const { PAYMENT_METHODS } = require('./Payment');

const CORRECTION_STATUSES = Object.freeze({
  PENDING:  'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
});

const paymentCorrectionSchema = new mongoose.Schema(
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
    requestedChanges: {
      paymentMethod:   { type: String, enum: [...PAYMENT_METHODS, null], default: null },
      referenceNumber: { type: String, trim: true, maxlength: 80, default: null },
      receivedAt:      { type: Date, default: null },
      remarks:         { type: String, trim: true, maxlength: 500, default: null },
    },
    reason: {
      type: String,
      required: [true, 'Correction reason is required'],
      trim: true,
      minlength: [5, 'Correction reason must be at least 5 characters'],
      maxlength: 500,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(CORRECTION_STATUSES),
      default: CORRECTION_STATUSES.PENDING,
    },
    beforeSnapshot: { type: mongoose.Schema.Types.Mixed, required: true },
    afterSnapshot:  { type: mongoose.Schema.Types.Mixed, default: null },
    requestedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    approvedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt:     { type: Date, default: null },
    rejectedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt:     { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    createdBy:      { ...auditFields.createdBy, immutable: true },
    updatedBy:      auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'payment_corrections',
  }
);

paymentCorrectionSchema.index(
  { instituteId: 1, paymentId: 1, status: 1 },
  { name: 'idx_payment_corr_payment_status' }
);
paymentCorrectionSchema.index(
  { instituteId: 1, status: 1, createdAt: -1 },
  { name: 'idx_payment_corr_status_date' }
);

paymentCorrectionSchema.plugin(tenantScope);

const PaymentCorrection = mongoose.model('PaymentCorrection', paymentCorrectionSchema);

module.exports = PaymentCorrection;
module.exports.CORRECTION_STATUSES = CORRECTION_STATUSES;
