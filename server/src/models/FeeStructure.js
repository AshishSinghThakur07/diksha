// server/src/models/FeeStructure.js
// Tenant-scoped Institute Fee Structure Definition Model (Module 36).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const FEE_COMPONENT_TYPES = Object.freeze([
  'registration',
  'admission',
  'tuition',
  'examination',
  'laboratory',
  'transport',
  'miscellaneous',
]);

const FEE_FREQUENCIES = Object.freeze(['one_time', 'recurring']);
const FEE_RECURRENCE_INTERVALS = Object.freeze(['monthly', 'quarterly', 'half_yearly', 'annual']);
const FEE_STRUCTURE_STATUSES = Object.freeze({
  DRAFT:    'draft',
  ACTIVE:   'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
});

const LATE_FEE_TYPES = Object.freeze(['fixed', 'percentage']);

const STRUCTURE_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9_-]{0,30}[A-Z0-9])?$/;

const nonNegativeInt = (fieldLabel) => ({
  type: Number,
  required: true,
  min: [0, `${fieldLabel} cannot be negative`],
  validate: {
    validator: Number.isInteger,
    message: `${fieldLabel} must be an integer in minor currency units`,
  },
});

const feeComponentSchema = new mongoose.Schema(
  {
    componentType: {
      type: String,
      required: true,
      enum: FEE_COMPONENT_TYPES,
    },
    label: {
      type: String,
      required: [true, 'Component label is required'],
      trim: true,
      maxlength: 120,
    },
    amountMinor: nonNegativeInt('Component amount'),
    isOptional: {
      type: Boolean,
      default: false,
    },
  },
  { _id: true }
);

const lateFeePolicySchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    feeType: { type: String, enum: LATE_FEE_TYPES, default: 'fixed' },
    amountMinor: { type: Number, default: 0, min: 0, validate: { validator: Number.isInteger, message: 'Late fee minor amount must be an integer' } },
    percentage: { type: Number, default: 0, min: 0, max: 100 },
    graceDays: { type: Number, default: 0, min: 0, max: 90, validate: { validator: Number.isInteger, message: 'Grace days must be an integer' } },
  },
  { _id: false }
);

const installmentConfigSchema = new mongoose.Schema(
  {
    enabled: { type: Boolean, default: false },
    installmentsCount: { type: Number, default: 1, min: 1, max: 60, validate: { validator: Number.isInteger, message: 'Installments count must be an integer' } },
    intervalDays: { type: Number, default: 30, min: 1, max: 365, validate: { validator: Number.isInteger, message: 'Interval days must be an integer' } },
    firstDueDate: { type: Date, default: null },
    lateFeePolicy: { type: lateFeePolicySchema, default: () => ({}) },
  },
  { _id: false }
);

const feeStructureSchema = new mongoose.Schema(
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
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      required: [true, 'Academic session is required'],
    },
    name: {
      type: String,
      required: [true, 'Fee structure name is required'],
      trim: true,
      minlength: [2, 'Fee structure name must be at least 2 characters'],
      maxlength: [160, 'Fee structure name cannot exceed 160 characters'],
    },
    structureCode: {
      type: String,
      required: [true, 'Structure code is required'],
      trim: true,
      uppercase: true,
      maxlength: [32, 'Structure code cannot exceed 32 characters'],
      validate: {
        validator: (v) => STRUCTURE_CODE_REGEX.test(v),
        message: 'Structure code must contain uppercase letters, numbers, hyphens or underscores',
      },
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    applicableCourseIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Course' }],
      default: [],
    },
    applicableBatchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
    },
    frequency: {
      type: String,
      required: true,
      enum: FEE_FREQUENCIES,
      default: 'one_time',
    },
    recurrenceInterval: {
      type: String,
      enum: [...FEE_RECURRENCE_INTERVALS, null],
      default: null,
    },
    currency: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      default: 'INR',
      maxlength: 8,
    },
    components: {
      type: [feeComponentSchema],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length >= 1,
        message: 'At least one fee component is required',
      },
    },
    totalAmountMinor: nonNegativeInt('Total fee amount'),
    mandatoryAmountMinor: nonNegativeInt('Mandatory fee amount'),
    defaultDueDate: {
      type: Date,
      default: null,
    },
    installmentConfig: {
      type: installmentConfigSchema,
      default: () => ({}),
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(FEE_STRUCTURE_STATUSES),
      default: FEE_STRUCTURE_STATUSES.DRAFT,
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'fee_structures',
  }
);

feeStructureSchema.index(
  { instituteId: 1, structureCode: 1 },
  {
    unique: true,
    partialFilterExpression: { archivedAt: null },
    name: 'idx_fee_structure_unique_code',
  }
);
feeStructureSchema.index(
  { instituteId: 1, academicSessionId: 1, status: 1 },
  { name: 'idx_fee_structure_session_status' }
);
feeStructureSchema.index(
  { instituteId: 1, branchId: 1, status: 1 },
  { name: 'idx_fee_structure_branch_status' }
);

feeStructureSchema.plugin(tenantScope);

const FeeStructure = mongoose.model('FeeStructure', feeStructureSchema);

module.exports = FeeStructure;
module.exports.FEE_COMPONENT_TYPES = FEE_COMPONENT_TYPES;
module.exports.FEE_FREQUENCIES = FEE_FREQUENCIES;
module.exports.FEE_RECURRENCE_INTERVALS = FEE_RECURRENCE_INTERVALS;
module.exports.FEE_STRUCTURE_STATUSES = FEE_STRUCTURE_STATUSES;
module.exports.LATE_FEE_TYPES = LATE_FEE_TYPES;
