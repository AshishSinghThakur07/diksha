// server/src/models/StudentFee.js
// Tenant-scoped Immutable-Snapshot Student Fee Obligation Ledger Model (Module 36).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const STUDENT_FEE_STATUSES = Object.freeze({
  PENDING:        'pending',
  PARTIALLY_PAID: 'partially_paid',
  PAID:           'paid',
  OVERDUE:        'overdue',
  WAIVED:         'waived',
  CANCELLED:      'cancelled',
  ARCHIVED:       'archived',
});

const ACTIVE_OBLIGATION_STATUSES = Object.freeze([
  STUDENT_FEE_STATUSES.PENDING,
  STUDENT_FEE_STATUSES.PARTIALLY_PAID,
  STUDENT_FEE_STATUSES.PAID,
  STUDENT_FEE_STATUSES.OVERDUE,
  STUDENT_FEE_STATUSES.WAIVED,
]);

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

const studentFeeSchema = new mongoose.Schema(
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
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'Academic session is required'],
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
    },
    feeStructureId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeStructure',
      required: [true, 'Fee structure ID is required'],
      immutable: true,
    },
    // Immutable snapshot captured at assignment time so later edits to FeeStructure never rewrite obligations
    feeSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      immutable: true,
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'INR',
      immutable: true,
    },
    originalAmountMinor:   { ...nonNegativeInt('Original amount'), immutable: true },
    concessionAmountMinor: nonNegativeInt('Concession amount'),
    penaltyAmountMinor:    nonNegativeInt('Penalty amount'),
    waivedPenaltyMinor:    nonNegativeInt('Waived penalty amount'),
    payableAmountMinor:    nonNegativeInt('Payable amount'),
    paidAmountMinor:       nonNegativeInt('Paid amount'),
    outstandingAmountMinor: nonNegativeInt('Outstanding amount'),
    status: {
      type: String,
      required: true,
      enum: Object.values(STUDENT_FEE_STATUSES),
      default: STUDENT_FEE_STATUSES.PENDING,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: 1000,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    assignedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
      immutable: true,
    },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    cancellationReason: { type: String, trim: true, default: '', maxlength: 500 },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'student_fees',
  }
);

// Prevent duplicate active fee obligations for the same student + structure + academic session
studentFeeSchema.index(
  { instituteId: 1, studentId: 1, feeStructureId: 1, academicSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      archivedAt: null,
      status: { $in: ACTIVE_OBLIGATION_STATUSES },
    },
    name: 'idx_student_fee_unique_assignment',
  }
);
studentFeeSchema.index(
  { instituteId: 1, studentId: 1, status: 1 },
  { name: 'idx_student_fee_student_status' }
);
studentFeeSchema.index(
  { instituteId: 1, academicSessionId: 1, batchId: 1, status: 1 },
  { name: 'idx_student_fee_cohort_status' }
);

studentFeeSchema.plugin(tenantScope);

const StudentFee = mongoose.model('StudentFee', studentFeeSchema);

module.exports = StudentFee;
module.exports.STUDENT_FEE_STATUSES = STUDENT_FEE_STATUSES;
module.exports.ACTIVE_OBLIGATION_STATUSES = ACTIVE_OBLIGATION_STATUSES;
