// server/src/models/Payment.js
// Tenant-scoped Institute Student Fee Payment Record Model (Module 37).
// Strictly manual/offline collection tracking; never stores card numbers, CVV, or bank credentials.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const PAYMENT_METHODS = Object.freeze([
  'cash',
  'upi',
  'bank_transfer',
  'cheque',
  'card',
  'other',
]);

const PAYMENT_STATUSES = Object.freeze({
  RECORDED:             'recorded',
  PENDING_VERIFICATION: 'pending_verification',
  CONFIRMED:            'confirmed',
  REJECTED:             'rejected',
  REVERSED:             'reversed',
  PARTIALLY_REFUNDED:   'partially_refunded',
  REFUNDED:             'refunded',
});

const CONFIRMED_COLLECTION_STATUSES = Object.freeze([
  PAYMENT_STATUSES.CONFIRMED,
  PAYMENT_STATUSES.PARTIALLY_REFUNDED,
  PAYMENT_STATUSES.REFUNDED,
]);

const PAYMENT_TERMINAL_OR_NON_COLLECTION = Object.freeze([
  PAYMENT_STATUSES.REJECTED,
  PAYMENT_STATUSES.REVERSED,
]);

const positiveInt = (label) => ({
  type: Number,
  required: true,
  min: [1, `${label} must be positive in integer minor units`],
  validate: {
    validator: Number.isInteger,
    message: `${label} must be an integer in minor units`,
  },
});

const paymentSchema = new mongoose.Schema(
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
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    studentFeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentFee',
      required: [true, 'Student fee ID is required'],
      immutable: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
    },
    receiptNumber: {
      type: String,
      required: [true, 'Server-generated receipt number is required'],
      trim: true,
      uppercase: true,
      immutable: true,
      maxlength: 48,
    },
    receiptPeriodKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 12,
    },
    amountMinor: positiveInt('Payment amount'),
    refundedAmountMinor: {
      type: Number,
      default: 0,
      min: 0,
      validate: { validator: Number.isInteger, message: 'Refunded amount must be an integer in minor units' },
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'INR',
      maxlength: 8,
      immutable: true,
    },
    paymentMethod: {
      type: String,
      required: true,
      enum: PAYMENT_METHODS,
    },
    receivedAt: {
      type: Date,
      required: true,
    },
    recordedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
      immutable: true,
    },
    referenceNumber: {
      type: String,
      trim: true,
      default: '',
      maxlength: 80,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: 500,
    },
    internalNotes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(PAYMENT_STATUSES),
      default: PAYMENT_STATUSES.PENDING_VERIFICATION,
    },
    collectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    verifiedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt:  { type: Date, default: null },
    rejectedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt:  { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    reversedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reversedAt:  { type: Date, default: null },
    reversalReason: { type: String, trim: true, default: '', maxlength: 500 },
    replacesPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payment', default: null },
    reprintCount: { type: Number, default: 0, min: 0 },
    lastReprintedAt: { type: Date, default: null },
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 180,
    },
    archivedAt: { type: Date, default: null },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'payments',
  }
);

paymentSchema.index(
  { instituteId: 1, receiptNumber: 1 },
  { unique: true, name: 'idx_payment_unique_receipt' }
);
paymentSchema.index(
  { instituteId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    name: 'idx_payment_idempotency',
  }
);
paymentSchema.index(
  { instituteId: 1, studentId: 1, receivedAt: -1 },
  { name: 'idx_payment_student_history' }
);
paymentSchema.index(
  { instituteId: 1, studentFeeId: 1, status: 1 },
  { name: 'idx_payment_fee_status' }
);
paymentSchema.index(
  { instituteId: 1, status: 1, paymentMethod: 1, receivedAt: -1 },
  { name: 'idx_payment_reporting' }
);
paymentSchema.index(
  { instituteId: 1, branchId: 1, receivedAt: -1 },
  { name: 'idx_payment_branch_date' }
);

paymentSchema.plugin(tenantScope);

const Payment = mongoose.model('Payment', paymentSchema);

module.exports = Payment;
module.exports.PAYMENT_METHODS = PAYMENT_METHODS;
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
module.exports.CONFIRMED_COLLECTION_STATUSES = CONFIRMED_COLLECTION_STATUSES;
module.exports.PAYMENT_TERMINAL_OR_NON_COLLECTION = PAYMENT_TERMINAL_OR_NON_COLLECTION;
