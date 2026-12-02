// server/src/models/Institute.js
// Root tenant entity — every DIKSHA coaching institute is an Institute document

const mongoose = require('mongoose');
const { STATUS, auditFields, slugValidator } = require('../utils/schema/baseSchema');

// ─── Address Sub-Schema ────────────────────────────────────────────────────────
const addressSchema = new mongoose.Schema(
  {
    line1:   { type: String, trim: true, default: '' },
    line2:   { type: String, trim: true, default: '' },
    city:    { type: String, trim: true, default: '' },
    state:   { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '', match: [/^\d{6}$/, 'Pincode must be 6 digits'] },
    country: { type: String, trim: true, default: 'India' },
  },
  { _id: false }
);

// ─── Contact Sub-Schema ────────────────────────────────────────────────────────
const contactSchema = new mongoose.Schema(
  {
    phone:       { type: String, trim: true, default: '' },
    email:       { type: String, trim: true, lowercase: true, default: '' },
    website:     { type: String, trim: true, default: '' },
    whatsapp:    { type: String, trim: true, default: '' },
  },
  { _id: false }
);

// ─── Branding Sub-Schema ───────────────────────────────────────────────────────
const brandingSchema = new mongoose.Schema(
  {
    logoUrl:       { type: String, trim: true, default: '' },
    primaryColor:  { type: String, trim: true, default: '#1e40af' },
    secondaryColor:{ type: String, trim: true, default: '#ffffff' },
    faviconUrl:    { type: String, trim: true, default: '' },
  },
  { _id: false }
);

// ─── Settings Sub-Schema ───────────────────────────────────────────────────────
const settingsSchema = new mongoose.Schema(
  {
    language:         { type: String, enum: ['en', 'hi'], default: 'en' },
    timezone:         { type: String, default: 'Asia/Kolkata' },
    currency:         { type: String, default: 'INR' },
    allowSelfEnroll:  { type: Boolean, default: false },
    maxBranches:      { type: Number, default: 1, min: 1 },
    maxStudents:      { type: Number, default: 500 },
    storageQuotaBytes:  { type: Number, default: null, min: 0 },
    fileMaxUploadBytes: { type: Number, default: null, min: 1024 },
    feesEnabled:      { type: Boolean, default: true },
    attendanceEnabled:{ type: Boolean, default: true },
    attendanceLowThreshold: { type: Number, default: 75, min: 1, max: 100 },
    attendanceNearThresholdMargin: { type: Number, default: 5, min: 0, max: 25 },
    attendanceLateCountsAsPresent: { type: Boolean, default: true },
    attendanceLeaveCountsAsPresent: { type: Boolean, default: false },
    announcementCategories: {
      type: [String],
      default: [
        'General Notice',
        'Academic Update',
        'Examination Notice',
        'Holiday Notice',
        'Fee Reminder',
        'Event Announcement',
        'Urgent Notice',
        'Batch Update',
      ],
    },
    communityAllowParentReadOnly: { type: Boolean, default: false },
    communityPostTypes: {
      type: [String],
      default: [
        'General Discussion',
        'Academic Question',
        'Study Resource',
        'Doubt',
        'Assignment Discussion',
        'Important Update',
      ],
    },
    studyMaterialCategories: {
      type: [String],
      default: [
        'Class Notes',
        'Chapter Notes',
        'PDF Notes',
        'Worksheets',
        'Assignments Reference',
        'Practice Questions',
        'Previous Year Papers',
        'Important Questions',
        'Presentations',
        'Diagrams',
        'Reference Books',
        'Video Resources',
        'External Resources',
        'Other',
      ],
    },
  },
  { _id: false }
);

// ─── Institute Schema ──────────────────────────────────────────────────────────
const instituteSchema = new mongoose.Schema(
  {
    // Identity
    name: {
      type: String,
      required: [true, 'Institute name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [200, 'Name cannot exceed 200 characters'],
    },
    legalName: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Legal name cannot exceed 300 characters'],
    },
    slug: {
      type: String,
      required: [true, 'Slug is required'],
      // Uniqueness lives in the named index below — `unique: true` here would make Mongoose build a
      // second, auto-named `slug_1` index on the same key and fail with IndexOptionsConflict (code 85).
      lowercase: true,
      trim: true,
      validate: slugValidator,
    },

    // Status & Subscription
    status: {
      type: String,
      enum: Object.values(STATUS),
      default: STATUS.ACTIVE,
    },
    subscriptionPlan: {
      type: String,
      enum: ['trial', 'basic', 'professional', 'enterprise'],
      default: 'trial',
    },
    subscriptionExpiresAt: {
      type: Date,
      default: null,
    },
    sessionsRevokedAt: { type: Date },

    // Contact, Address, Branding, Settings
    contact:  { type: contactSchema,  default: () => ({}) },
    address:  { type: addressSchema,  default: () => ({}) },
    branding: { type: brandingSchema, default: () => ({}) },
    settings: { type: settingsSchema, default: () => ({}) },

    // Audit
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'institutes',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// Databases built before this was fixed may still carry an auto-named `slug_1` index on the same key,
// which blocks building this one: run `npm run migrate:institutes` (docs/database/indexes.md).
instituteSchema.index({ slug: 1 },   { unique: true, name: 'idx_institute_slug_unique' });
instituteSchema.index({ status: 1 },  { name: 'idx_institute_status' });
instituteSchema.index({ createdAt: -1 }, { name: 'idx_institute_created_desc' });

// ─── Virtual: display name ─────────────────────────────────────────────────────
instituteSchema.virtual('displayName').get(function () {
  return this.legalName || this.name;
});

// ─── Instance method: isActive ─────────────────────────────────────────────────
instituteSchema.methods.isActive = function () {
  return this.status === STATUS.ACTIVE;
};

const Institute = mongoose.model('Institute', instituteSchema);

module.exports = Institute;
