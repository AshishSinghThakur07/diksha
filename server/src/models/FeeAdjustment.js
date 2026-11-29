// server/src/models/FeeAdjustment.js
// Tenant-scoped Immutable Audit Trail for Concessions, Scholarships, Late Fees & Waivers (Module 36).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const ADJUSTMENT_TYPES = Object.freeze({
  CONCESSION_FIXED:      'concession_fixed',
  CONCESSION_PERCENTAGE: 'concession_percentage',
  SCHOLARSHIP:           'scholarship',
  DISCOUNT:              'discount',
  SPECIAL_ADJUSTMENT:    'special_adjustment',
  LATE_FEE:              'late_fee',
  LATE_FEE_WAIVER:       'late_fee_waiver',
});

const CONCESSION_ADJUSTMENT_TYPES = Object.freeze([
  ADJUSTMENT_TYPES.CONCESSION_FIXED,
  ADJUSTMENT_TYPES.CONCESSION_PERCENTAGE,
  ADJUSTMENT_TYPES.SCHOLARSHIP,
  ADJUSTMENT_TYPES.DISCOUNT,
  ADJUSTMENT_TYPES.SPECIAL_ADJUSTMENT,
]);

const APPROVAL_STATUSES = Object.freeze({
  PENDING:  'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  APPLIED:  'applied',
});

const feeAdjustmentSchema = new mongoose.Schema(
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
    studentFeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StudentFee',
      required: [true, 'Student fee ID is required'],
      immutable: true,
    },
    installmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeInstallment',
      default: null,
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    adjustmentType: {
      type: String,
      required: true,
      enum: Object.values(ADJUSTMENT_TYPES),
      immutable: true,
    },
    percentage: {
      type: Number,
      default: null,
      min: 0,
      max: 100,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: [1, 'Adjustment amount must be positive in minor units'],
      validate: {
        validator: Number.isInteger,
        message: 'Adjustment amount must be an integer in minor units',
      },
      immutable: true,
    },
    reason: {
      type: String,
      required: [true, 'Adjustment reason is required'],
      trim: true,
      minlength: [3, 'Reason must be at least 3 characters'],
      maxlength: [500, 'Reason cannot exceed 500 characters'],
    },
    approvalStatus: {
      type: String,
      required: true,
      enum: Object.values(APPROVAL_STATUSES),
      default: APPROVAL_STATUSES.PENDING,
    },
    idempotencyKey: {
      type: String,
      default: null,
      trim: true,
      maxlength: 180,
    },
    beforeSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    afterSnapshot:  { type: mongoose.Schema.Types.Mixed, default: null },
    requestedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
    approvedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    approvedAt:     { type: Date, default: null },
    rejectedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    rejectedAt:     { type: Date, default: null },
    rejectionReason: { type: String, trim: true, default: '', maxlength: 500 },
    createdBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, immutable: true },
  },
  {
    timestamps: true,
    collection: 'fee_adjustments',
  }
);

feeAdjustmentSchema.index(
  { instituteId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
    name: 'idx_fee_adjustment_idempotency',
  }
);
feeAdjustmentSchema.index(
  { instituteId: 1, studentFeeId: 1, createdAt: -1 },
  { name: 'idx_fee_adjustment_fee_history' }
);
feeAdjustmentSchema.index(
  { instituteId: 1, approvalStatus: 1, createdAt: -1 },
  { name: 'idx_fee_adjustment_status' }
);

feeAdjustmentSchema.plugin(tenantScope);

const FeeAdjustment = mongoose.model('FeeAdjustment', feeAdjustmentSchema);

module.exports = FeeAdjustment;
module.exports.ADJUSTMENT_TYPES = ADJUSTMENT_TYPES;
module.exports.CONCESSION_ADJUSTMENT_TYPES = CONCESSION_ADJUSTMENT_TYPES;
module.exports.APPROVAL_STATUSES = APPROVAL_STATUSES;
