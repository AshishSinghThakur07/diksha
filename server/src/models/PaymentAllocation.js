// server/src/models/PaymentAllocation.js
// Tenant-scoped Allocation Mapping Between Payments & Student Fee Installments (Module 37).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const ALLOCATION_STATUSES = Object.freeze({
  PENDING:   'pending',
  APPLIED:   'applied',
  REVERSED:  'reversed',
  CANCELLED: 'cancelled',
});

const paymentAllocationSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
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
    installmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'FeeInstallment',
      required: [true, 'Installment ID is required'],
      immutable: true,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: [1, 'Allocated amount must be at least 1 minor unit'],
      validate: {
        validator: Number.isInteger,
        message: 'Allocated amount must be an integer in minor units',
      },
      immutable: true,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(ALLOCATION_STATUSES),
      default: ALLOCATION_STATUSES.PENDING,
    },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'payment_allocations',
  }
);

paymentAllocationSchema.index(
  { instituteId: 1, paymentId: 1, installmentId: 1 },
  { unique: true, name: 'idx_payment_alloc_unique_pair' }
);
paymentAllocationSchema.index(
  { instituteId: 1, studentFeeId: 1, status: 1 },
  { name: 'idx_payment_alloc_fee_status' }
);

paymentAllocationSchema.plugin(tenantScope);

const PaymentAllocation = mongoose.model('PaymentAllocation', paymentAllocationSchema);

module.exports = PaymentAllocation;
module.exports.ALLOCATION_STATUSES = ALLOCATION_STATUSES;
