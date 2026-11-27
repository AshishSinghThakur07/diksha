// server/src/models/File.js
// Centralized tenant-scoped File metadata & private fallback binary schema (Module 21).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const FILE_CATEGORIES = Object.freeze([
  'study_material',
  'assignment',
  'question_bank',
  'announcement',
  'community',
  'profile_avatar',
  'institute_branding',
  'general_document',
]);

const FILE_STATUSES = Object.freeze([
  'pending',
  'active',
  'soft_deleted',
  'delete_failed',
  'deleted',
]);

const STORAGE_PROVIDERS = Object.freeze(['cloudinary', 'mongodb']);

const CLOUDINARY_RESOURCE_TYPES = Object.freeze(['image', 'raw', 'video', 'auto']);

const DELIVERY_TYPES = Object.freeze(['authenticated', 'upload', 'private_db']);

const ACCESS_LEVELS = Object.freeze(['private', 'restricted', 'institute', 'public_branding']);

const RESOURCE_TYPE_REFS = Object.freeze([
  'Announcement',
  'CommunityPost',
  'Batch',
  'User',
  'Tutor',
  'Parent',
  'Institute',
  'StudyMaterial',
  'Assignment',
  'AssignmentSubmission',
  'Question',
  'None',
]);

const OWNER_TYPES = Object.freeze(['institute', 'branch', 'user', 'tutor', 'parent', 'student']);

const SHA256_HEX = /^[a-f0-9]{64}$/;

const fileSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    storedName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255,
    },
    extension: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 20,
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 160,
    },
    sizeBytes: {
      type: Number,
      required: true,
      min: 1,
      max: 25 * 1024 * 1024,
    },
    checksumSha256: {
      type: String,
      default: null,
      trim: true,
      lowercase: true,
      validate: {
        validator: (value) => value === null || value === undefined || SHA256_HEX.test(value),
        message: 'checksumSha256 must be a valid 64-character lowercase SHA-256 hex digest.',
      },
    },
    category: {
      type: String,
      required: true,
      enum: FILE_CATEGORIES,
    },
    storageProvider: {
      type: String,
      required: true,
      enum: STORAGE_PROVIDERS,
      default: 'cloudinary',
    },
    folder: {
      type: String,
      default: '',
      trim: true,
      maxlength: 300,
    },
    publicId: {
      type: String,
      required: true,
      trim: true,
      maxlength: 400,
    },
    resourceType: {
      type: String,
      required: true,
      enum: CLOUDINARY_RESOURCE_TYPES,
      default: 'raw',
    },
    deliveryType: {
      type: String,
      required: true,
      enum: DELIVERY_TYPES,
      default: 'authenticated',
    },
    format: {
      type: String,
      default: '',
      trim: true,
      lowercase: true,
      maxlength: 24,
    },
    version: {
      type: String,
      default: null,
      trim: true,
      maxlength: 40,
    },
    secureUrl: {
      type: String,
      default: null,
      trim: true,
      maxlength: 1000,
    },
    binaryData: {
      type: Buffer,
      default: null,
      select: false,
    },
    resourceTypeRef: {
      type: String,
      required: true,
      enum: RESOURCE_TYPE_REFS,
      default: 'None',
    },
    resourceId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    ownerType: {
      type: String,
      required: true,
      enum: OWNER_TYPES,
      default: 'user',
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    accessLevel: {
      type: String,
      required: true,
      enum: ACCESS_LEVELS,
      default: 'restricted',
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    status: {
      type: String,
      required: true,
      enum: FILE_STATUSES,
      default: 'active',
    },
    quotaReservedBytes: {
      type: Number,
      default: 0,
      min: 0,
    },
    quotaCounted: {
      type: Boolean,
      default: false,
    },
    clientRequestId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    uploadTicketExpiresAt: {
      type: Date,
      default: null,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    restoreExpiresAt: {
      type: Date,
      default: null,
    },
    purgeAttemptCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    purgeError: {
      type: String,
      default: null,
      maxlength: 500,
    },
    replacedByFileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    replacesFileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  {
    timestamps: true,
    collection: 'files',
  }
);

fileSchema.pre('validate', function validateResourceLink(next) {
  if (this.resourceId && this.resourceTypeRef === 'None') {
    return next(new Error('resourceTypeRef is required when resourceId is supplied.'));
  }
  if (this.accessLevel === 'public_branding' && this.category !== 'institute_branding') {
    return next(new Error('public_branding access level is restricted to institute_branding files.'));
  }
  if (this.storageProvider === 'mongodb' && this.status === 'active' && !this.binaryData) {
    // Allow partial query updates where binaryData is excluded by default select:false when already persisted
    if (this.isNew) {
      return next(new Error('binaryData buffer is required when using internal database storage fallback.'));
    }
  }
  return next();
});

fileSchema.index(
  { instituteId: 1, category: 1, status: 1, createdAt: -1 },
  { name: 'idx_file_inst_cat_status' }
);
fileSchema.index(
  { instituteId: 1, branchId: 1, status: 1, createdAt: -1 },
  { name: 'idx_file_inst_branch_status' }
);
fileSchema.index(
  { instituteId: 1, resourceTypeRef: 1, resourceId: 1, status: 1 },
  { name: 'idx_file_resource' }
);
fileSchema.index(
  { instituteId: 1, uploadedBy: 1, status: 1, createdAt: -1 },
  { name: 'idx_file_uploader' }
);
fileSchema.index(
  { instituteId: 1, publicId: 1 },
  { unique: true, name: 'idx_file_public_id' }
);
fileSchema.index(
  { instituteId: 1, checksumSha256: 1, status: 1 },
  { name: 'idx_file_checksum' }
);
fileSchema.index(
  { instituteId: 1, uploadedBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_file_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);
fileSchema.index(
  { status: 1, deletedAt: 1 },
  { name: 'idx_file_lifecycle_cleanup' }
);

/**
 * Serialize file metadata without exposing private binary data or raw internal Cloudinary URLs
 * for non-public assets.
 */
fileSchema.methods.toSafeJSON = function toSafeJSON() {
  const raw = typeof this.toObject === 'function' ? this.toObject({ virtuals: false }) : { ...this };
  delete raw.binaryData;
  if (raw.accessLevel !== 'public_branding') {
    delete raw.secureUrl;
  }
  return raw;
};

fileSchema.plugin(tenantScope);

const File = mongoose.model('File', fileSchema);

module.exports = File;
module.exports.FILE_CATEGORIES = FILE_CATEGORIES;
module.exports.FILE_STATUSES = FILE_STATUSES;
module.exports.STORAGE_PROVIDERS = STORAGE_PROVIDERS;
module.exports.CLOUDINARY_RESOURCE_TYPES = CLOUDINARY_RESOURCE_TYPES;
module.exports.DELIVERY_TYPES = DELIVERY_TYPES;
module.exports.ACCESS_LEVELS = ACCESS_LEVELS;
module.exports.RESOURCE_TYPE_REFS = RESOURCE_TYPE_REFS;
module.exports.OWNER_TYPES = OWNER_TYPES;
