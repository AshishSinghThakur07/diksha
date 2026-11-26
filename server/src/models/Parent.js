// server/src/models/Parent.js
// A parent/guardian RECORD managed by an institute. Not a standalone auth system: optional `linkedUserId`
// links a Parent profile to an authenticated `User` (role: 'parent') in the same institute for Parent Portal access.
// Note: never stores a password, never exposes `userId` (backward-compatible with existing DTO/model contracts).
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.
// A parent is institute-scoped, NOT branch-scoped: one guardian may have children across different branches of the
// same institute (see docs/modules/module-10/ARCHITECTURE.md).
//
// Relationships to students are NOT stored here (see StudentGuardian) — this record never carries a studentId,
// and never duplicates student profile data.

const mongoose = require('mongoose');
const { auditFields, phoneValidator, emailValidator } = require('../utils/schema/baseSchema');
const { LANGUAGES } = require('../config/localization');
const tenantScope = require('../utils/schema/tenantScope');
const { searchTermsFor, dedupeKeyFor } = require('../parent/derive');

const PARENT_STATUS = Object.freeze({
  ACTIVE:   'active',
  ARCHIVED: 'archived',
});

const parentSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },

    firstName:  { type: String, required: [true, 'First name is required'], trim: true, minlength: [1, 'First name is required'], maxlength: [60, 'First name cannot exceed 60 characters'] },
    middleName: { type: String, trim: true, default: '', maxlength: [60, 'Middle name cannot exceed 60 characters'] },
    lastName:   { type: String, trim: true, default: '', maxlength: [60, 'Last name cannot exceed 60 characters'] },

    email:          { type: String, trim: true, lowercase: true, default: '', validate: emailValidator },
    phone:          { type: String, trim: true, default: '', validate: phoneValidator },
    alternatePhone: { type: String, trim: true, default: '', validate: phoneValidator },
    preferredLanguage: { type: String, enum: LANGUAGES, default: 'en' },

    status: { type: String, enum: Object.values(PARENT_STATUS), default: PARENT_STATUS.ACTIVE },

    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Optional login account link (User with role: 'parent' in the SAME institute)
    linkedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    linkedAt:     { type: Date, default: null },
    linkedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // DERIVED (see parent/derive.js) — never serialized, never accepted from a client
    searchTerms: { type: [String], default: [], select: false },
    dedupeKey:   { type: String, default: null, select: false },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'parents',
  }
);

parentSchema.index({ instituteId: 1, status: 1, lastName: 1, firstName: 1 }, { name: 'idx_parent_institute_list' });
parentSchema.index({ instituteId: 1, searchTerms: 1 }, { name: 'idx_parent_institute_search' });
parentSchema.index(
  { instituteId: 1, linkedUserId: 1 },
  { unique: true, partialFilterExpression: { linkedUserId: { $type: 'objectId' } }, name: 'idx_parent_institute_linked_user_unique' }
);

parentSchema.pre('validate', function enforceParentRules() {
  if (!this.phone && !this.email) this.invalidate('phone', 'Provide a phone number or an email address.');
  this.searchTerms = searchTermsFor(this);
  this.dedupeKey = dedupeKeyFor(this);
});

parentSchema.plugin(tenantScope);

const Parent = mongoose.model('Parent', parentSchema);

module.exports = Parent;
module.exports.PARENT_STATUS = PARENT_STATUS;
