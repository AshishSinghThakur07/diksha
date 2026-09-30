// server/src/models/Branch.js
// Branch entity — belongs to an Institute
// A coaching center can have multiple branches (locations)

const mongoose = require('mongoose');
const { STATUS, auditFields, slugValidator } = require('../utils/schema/baseSchema');

const branchSchema = new mongoose.Schema(
  {
    // Tenant ownership (REQUIRED for multi-tenant isolation)
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
    },

    // Identity
    name: {
      type: String,
      required: [true, 'Branch name is required'],
      trim: true,
      minlength: [2, 'Branch name must be at least 2 characters'],
      maxlength: [200, 'Branch name cannot exceed 200 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      lowercase: true,
      trim: true,
      validate: slugValidator,
    },
    code: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
      maxlength: [10, 'Branch code cannot exceed 10 characters'],
    },

    // Contact & Location
    phone:   { type: String, trim: true, default: '' },
    email:   { type: String, trim: true, lowercase: true, default: '' },
    address: {
      line1:   { type: String, trim: true, default: '' },
      city:    { type: String, trim: true, default: '' },
      state:   { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
    },

    // Settings
    status: {
      type: String,
      enum: Object.values(STATUS),
      default: STATUS.ACTIVE,
    },
    isHeadOffice: { type: Boolean, default: false },

    // Audit
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'branches',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// Slug unique within an institute (slug need not be globally unique)
branchSchema.index(
  { instituteId: 1, slug: 1 },
  { unique: true, name: 'idx_branch_institute_slug_unique' }
);
branchSchema.index({ instituteId: 1 }, { name: 'idx_branch_institute' });
branchSchema.index({ instituteId: 1, status: 1 }, { name: 'idx_branch_institute_status' });

const Branch = mongoose.model('Branch', branchSchema);
module.exports = Branch;
