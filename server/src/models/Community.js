// server/src/models/Community.js
// Batch-scoped discussion community for DIKSHA (Module 20).
// Enforces 1:1 batch isolation inside instituteId and reuses Batch membership as canonical authority.

const mongoose = require('mongoose');
const Branch = require('./Branch');
const Batch = require('./Batch');
const AcademicSession = require('./AcademicSession');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const COMMUNITY_STATUS = Object.freeze({
  ACTIVE:   'active',
  LOCKED:   'locked',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
});

const DEFAULT_COMMUNITY_POST_TYPES = Object.freeze([
  'General Discussion',
  'Academic Question',
  'Study Resource',
  'Doubt',
  'Assignment Discussion',
  'Important Update',
]);

const communitySettingsSchema = new mongoose.Schema(
  {
    allowStudentPosts:   { type: Boolean, default: true },
    allowComments:       { type: Boolean, default: true },
    allowReplies:        { type: Boolean, default: true },
    allowReactions:      { type: Boolean, default: true },
    allowAttachments:    { type: Boolean, default: true },
    allowParentReadOnly: { type: Boolean, default: false },
    maxPinnedPosts:      { type: Number, default: 3, min: 1, max: 10 },
  },
  { _id: false }
);

const communitySchema = new mongoose.Schema(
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
      required: [true, 'Branch ID is required'],
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch ID is required'],
      immutable: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    title: {
      type: String,
      required: [true, 'Community title is required'],
      trim: true,
      minlength: [2, 'Title must be at least 2 characters'],
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    guidelines: {
      type: String,
      trim: true,
      default: 'Stay respectful, keep discussions academic and relevant to this batch, and avoid spam or sharing confidential credentials.',
      maxlength: [4000, 'Guidelines cannot exceed 4000 characters'],
    },
    pinnedGuidelines: {
      type: Boolean,
      default: true,
    },
    status: {
      type: String,
      enum: Object.values(COMMUNITY_STATUS),
      default: COMMUNITY_STATUS.ACTIVE,
    },
    settings: {
      type: communitySettingsSchema,
      default: () => ({}),
    },
    postCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'communities',
  }
);

communitySchema.index(
  { instituteId: 1, batchId: 1 },
  { unique: true, name: 'idx_community_batch_unique' }
);
communitySchema.index(
  { instituteId: 1, branchId: 1, status: 1, archivedAt: 1, updatedAt: -1 },
  { name: 'idx_community_branch_status' }
);

communitySchema.pre('validate', async function enforceCommunityRules() {
  if (this.isNew && this.instituteId && this.batchId) {
    const batch = await Batch.findOne({ _id: this.batchId }).byTenant(this.instituteId).select('branchId').lean();
    if (!batch) {
      this.invalidate('batchId', 'Batch not found in this institute.');
    } else if (!this.branchId) {
      this.branchId = batch.branchId;
    } else if (String(batch.branchId) !== String(this.branchId)) {
      this.invalidate('branchId', 'Community branch must match the owning batch branch.');
    }
  }
  if (this.isNew && this.instituteId && this.branchId) {
    const br = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!br) this.invalidate('branchId', 'Branch not found in this institute.');
  }
  if (this.academicSessionId && this.instituteId) {
    const ses = await AcademicSession.exists({ _id: this.academicSessionId }).byTenant(this.instituteId);
    if (!ses) this.invalidate('academicSessionId', 'Academic session not found in this institute.');
  }
});

communitySchema.plugin(tenantScope);

const Community = mongoose.model('Community', communitySchema);

module.exports = Community;
module.exports.COMMUNITY_STATUS = COMMUNITY_STATUS;
module.exports.DEFAULT_COMMUNITY_POST_TYPES = DEFAULT_COMMUNITY_POST_TYPES;
