// server/src/models/Branch.js
// Branch entity — belongs to exactly one Institute (the tenant).
// A coaching institute can run several branches (locations).
//
// Isolation: `instituteId` is required + immutable, and the tenantScope plugin makes every query
// on this model declare its tenant (see utils/schema/tenantScope.js).

const mongoose = require('mongoose');
const { auditFields, slugValidator, phoneValidator } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');
const {
  LANGUAGES,
  DATE_FORMATS,
  TIME_FORMATS,
  isValidTimezone,
  isValidCurrency,
} = require('../config/localization');

// ─── Controlled vocabulary ─────────────────────────────────────────────────────
const BRANCH_STATUS = Object.freeze({
  ACTIVE:    'active',
  SUSPENDED: 'suspended',
  ARCHIVED:  'archived',
});

// 1–10 chars, upper-case letters/digits, hyphens allowed inside (not at the ends). e.g. LKO01, MAIN, DEL-NORTH
const BRANCH_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9-]{0,8}[A-Z0-9])?$/;
const PINCODE_REGEX     = /^\d{6}$/;
const EMAIL_REGEX       = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const emailValidator = {
  validator: (v) => !v || (v.length <= 254 && EMAIL_REGEX.test(v)),
  message: (props) => `"${props.value}" is not a valid email address.`,
};

// ─── Sub-schemas ───────────────────────────────────────────────────────────────
const addressSchema = new mongoose.Schema(
  {
    line1:   { type: String, trim: true, default: '', maxlength: 200 },
    line2:   { type: String, trim: true, default: '', maxlength: 200 },
    city:    { type: String, trim: true, default: '', maxlength: 100 },
    state:   { type: String, trim: true, default: '', maxlength: 100 },
    pincode: { type: String, trim: true, default: '', validate: {
      validator: (v) => !v || PINCODE_REGEX.test(v),
      message: 'Pincode must be 6 digits.',
    } },
    country: { type: String, trim: true, default: 'India', maxlength: 100 },
  },
  { _id: false }
);

const contactPersonSchema = new mongoose.Schema(
  {
    name:  { type: String, trim: true, default: '', maxlength: 100 },
    phone: { type: String, trim: true, default: '', validate: phoneValidator },
  },
  { _id: false }
);

// Every setting is a NULLABLE OVERRIDE: null means "inherit from the institute / platform default".
const settingsSchema = new mongoose.Schema(
  {
    language:   { type: String, enum: [...LANGUAGES, null],     default: null },
    timezone:   { type: String, default: null, validate: {
      validator: (v) => v === null || isValidTimezone(v),
      message: (props) => `"${props.value}" is not a valid IANA time zone.`,
    } },
    currency:   { type: String, default: null, validate: {
      validator: (v) => v === null || isValidCurrency(v),
      message: (props) => `"${props.value}" is not a valid ISO-4217 currency code.`,
    } },
    dateFormat: { type: String, enum: [...DATE_FORMATS, null],  default: null },
    timeFormat: { type: String, enum: [...TIME_FORMATS, null],  default: null },
  },
  { _id: false }
);

// ─── Branch schema ─────────────────────────────────────────────────────────────
const branchSchema = new mongoose.Schema(
  {
    // Tenant ownership — required, never reassigned through a normal update
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },

    // Identity
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true,
      minlength: [2, 'Branch name must be at least 2 characters'],
      maxlength: [200, 'Branch name cannot exceed 200 characters'],
    },
    code: {
      type: String,
      required: [true, 'Branch code is required'],
      trim: true,
      uppercase: true,
      validate: {
        validator: (v) => BRANCH_CODE_REGEX.test(v),
        message: (props) =>
          `"${props.value}" is not a valid branch code. Use 1–10 letters, digits or inner hyphens.`,
      },
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      lowercase: true,
      trim: true,
      maxlength: [80, 'Slug cannot exceed 80 characters'],
      validate: slugValidator,
    },
    description: { type: String, trim: true, default: '', maxlength: [1000, 'Description cannot exceed 1000 characters'] },

    // Contact & location
    phone:         { type: String, trim: true, default: '', validate: phoneValidator },
    email:         { type: String, trim: true, lowercase: true, default: '', validate: emailValidator },
    contactPerson: { type: contactPersonSchema, default: () => ({}) },
    address:       { type: addressSchema,       default: () => ({}) },

    // Lifecycle
    status: {
      type: String,
      enum: Object.values(BRANCH_STATUS),
      default: BRANCH_STATUS.ACTIVE,
    },
    // Server-controlled. Never accepted from a client request body.
    isHeadOffice: { type: Boolean, default: false },

    // Localization overrides (null = inherit)
    settings: { type: settingsSchema, default: () => ({}) },

    // Audit
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'branches',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// Slug and code are unique WITHIN an institute, not globally.
branchSchema.index({ instituteId: 1, slug: 1 }, { unique: true, name: 'idx_branch_institute_slug_unique' });
branchSchema.index({ instituteId: 1, code: 1 }, { unique: true, name: 'idx_branch_institute_code_unique' });
// At most one head office per institute.
branchSchema.index(
  { instituteId: 1 },
  { unique: true, partialFilterExpression: { isHeadOffice: true }, name: 'idx_branch_institute_headoffice_unique' }
);
branchSchema.index({ instituteId: 1, status: 1 }, { name: 'idx_branch_institute_status' });
branchSchema.index({ instituteId: 1, name: 1 },   { name: 'idx_branch_institute_name' });

// ─── Plugins ───────────────────────────────────────────────────────────────────
branchSchema.plugin(tenantScope);

// ─── Helpers ───────────────────────────────────────────────────────────────────
/**
 * A branch is "operational" only while active. Future modules (batches, attendance, fees…)
 * must use this instead of comparing status strings.
 */
const isOperational = (branch) => !!branch && branch.status === BRANCH_STATUS.ACTIVE;

const Branch = mongoose.model('Branch', branchSchema);

module.exports = Branch;
module.exports.BRANCH_STATUS = BRANCH_STATUS;
module.exports.BRANCH_CODE_REGEX = BRANCH_CODE_REGEX;
module.exports.isOperational = isOperational;
