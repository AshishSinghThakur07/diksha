// server/src/models/FeeInstallment.js
// Tenant-scoped Student Fee Installment & Idempotent Late-Fee Schedule Model (Module 36).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const INSTALLMENT_STATUSES = Object.freeze({
  PENDING:        'pending',
  PARTIALLY_PAID: 'partially_paid',
  PAID:           'paid',
  OVERDUE:        'overdue',
  WAIVED:         'waived',
  CANCELLED:      'cancelled',
});

const nonNegativeInt = (fieldLabel) => ({
  type: Number,
  required: true,
  default: 0,
  min: [0, `${fieldLabel} cannot be negative`],
  validate: {
    validator: Number.isInteger,
    message: `${fieldLabel} must be an integer in minor units`,
  },
});

const feeInstallmentSchema = new mongoose.Schema(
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
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    installmentNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      validate: { validator: Number.isInteger, message: 'Installment number must be an integer' },
    },
    label: {
      type: String,
      trim: true,
      default: 'Installment',
      maxlength: 120,
    },
    amountMinor:            nonNegativeInt('Installment amount'),
    penaltyMinor:           nonNegativeInt('Penalty amount'),
    waivedPenaltyMinor:     nonNegativeInt('Waived penalty amount'),
    paidAmountMinor:        nonNegativeInt('Paid amount'),
    outstandingAmountMinor: nonNegativeInt('Outstanding amount'),
    dueDate: {
      type: Date,
      required: [true, 'Due date is required'],
    },
    graceEndsAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(INSTALLMENT_STATUSES),
      default: INSTALLMENT_STATUSES.PENDING,
    },
    lateFeeRuleKey: {
      type: String,
      default: null,
      maxlength: 160,
    },
    lateFeeEvaluatedAt: {
      type: Date,
      default: null,
    },
    archivedAt: { type: Date, default: null },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'fee_installments',
  }
);

feeInstallmentSchema.index(
  { instituteId: 1, studentFeeId: 1, installmentNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { archivedAt: null },
    name: 'idx_fee_installment_unique_seq',
  }
);
feeInstallmentSchema.index(
  { instituteId: 1, studentId: 1, status: 1, dueDate: 1 },
  { name: 'idx_fee_installment_student_due' }
);
feeInstallmentSchema.index(
  { instituteId: 1, status: 1, dueDate: 1 },
  { name: 'idx_fee_installment_due_status' }
);

feeInstallmentSchema.plugin(tenantScope);

const FeeInstallment = mongoose.model('FeeInstallment', feeInstallmentSchema);

module.exports = FeeInstallment;
module.exports.INSTALLMENT_STATUSES = INSTALLMENT_STATUSES;
