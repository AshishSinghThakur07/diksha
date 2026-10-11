// server/src/models/Tutor.js
// A tutor RECORD managed by an institute. It is NOT an authentication account: no password, no login — `linkedUserId` only ever points at an
// EXISTING login account through an explicit, authorized action (see tutor.service.js `linkTutorAccount`); it is never set on create.
//
//   Institute → Tutor (record) → TutorBranchAssignment (many-to-many, own collection) → Branch
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.
// A tutor is NOT tied to a single branch (unlike Student): see docs/modules/module-11/ARCHITECTURE.md §4 for why branch association is a
// separate join collection instead of a field here.
//
// Only data the product needs is stored. Never stored: credentials, payroll/salary/bank details, identity-document or government numbers,
// class/batch/timetable assignments, attendance or performance data, document bytes (no storage provider — DOCUMENTS.md).

const mongoose = require('mongoose');
const { auditFields, phoneValidator, emailValidator } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');
const { searchTermsFor } = require('../tutor/derive');

// ─── Controlled vocabulary ─────────────────────────────────────────────────────
const TUTOR_STATUS = Object.freeze({
  ACTIVE:    'active',
  INACTIVE:  'inactive',
  SUSPENDED: 'suspended',
  ARCHIVED:  'archived',
});

/** Statuses of a tutor who is currently ENGAGED and occupies a plan seat. */
const OCCUPYING_STATUSES = Object.freeze([TUTOR_STATUS.ACTIVE, TUTOR_STATUS.INACTIVE, TUTOR_STATUS.SUSPENDED]);

const EMPLOYMENT_TYPES = Object.freeze(['full_time', 'part_time', 'contract', 'visiting']);

const MAX_EXPERTISE_SUBJECTS = 20;
const EARLIEST_BIRTH = new Date('1900-01-01T00:00:00.000Z');

const studentDateRule = {
  validator: (v) => v === null || v === undefined || (v >= EARLIEST_BIRTH && v <= new Date()),
  message: 'Date of birth must be a past date after 1900.',
};

// ─── Tutor schema ──────────────────────────────────────────────────────────────
const tutorSchema = new mongoose.Schema(
  {
    // Tenant ownership — required, never reassigned
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },

    // Identity — assigned by the server, unique per institute (unique index below)
    tutorCode: {
      type: String,
      required: [true, 'Tutor code is required'],
      trim: true,
      immutable: true,
      maxlength: [30, 'Tutor code cannot exceed 30 characters'],
    },
    firstName:  { type: String, required: [true, 'First name is required'], trim: true, minlength: [1, 'First name is required'], maxlength: [60, 'First name cannot exceed 60 characters'] },
    middleName: { type: String, trim: true, default: '', maxlength: [60, 'Middle name cannot exceed 60 characters'] },
    lastName:   { type: String, trim: true, default: '', maxlength: [60, 'Last name cannot exceed 60 characters'] },

    // Contact — SENSITIVE, see docs/modules/module-11/AUTHORIZATION.md (tutor.view_sensitive_fields)
    email:           { type: String, trim: true, lowercase: true, default: '', validate: emailValidator },
    phone:           { type: String, trim: true, default: '', validate: phoneValidator },
    alternatePhone:  { type: String, trim: true, default: '', validate: phoneValidator },
    dateOfBirth: { type: Date, default: null, validate: studentDateRule },

    // Professional information
    qualificationSummary: { type: String, trim: true, default: '', maxlength: [300, 'Qualification summary cannot exceed 300 characters'] },
    experienceYears: { type: Number, default: null, min: [0, 'Experience cannot be negative'], max: [60, 'Experience cannot exceed 60 years'] },
    specialization:  { type: String, trim: true, default: '', maxlength: [150, 'Specialization cannot exceed 150 characters'] },
    bio:              { type: String, trim: true, default: '', maxlength: [1000, 'Bio cannot exceed 1000 characters'] },
    expertiseSubjects: {
      type: [{ type: String, trim: true, maxlength: 60 }],
      default: [],
      validate: { validator: (v) => v.length <= MAX_EXPERTISE_SUBJECTS, message: `A tutor cannot have more than ${MAX_EXPERTISE_SUBJECTS} subjects of expertise.` },
    },

    // Employment / engagement information — NO payroll, salary or accounting data (see ARCHITECTURE.md)
    employmentType: { type: String, enum: [...EMPLOYMENT_TYPES, null], default: null },
    joiningDate: {
      type: Date,
      default: null,
      validate: { validator: (v) => !v || v <= new Date(Date.now() + 24 * 60 * 60 * 1000), message: 'Joining date cannot be in the future.' },
    },
    employmentEndDate: {
      type: Date,
      default: null,
      validate: {
        validator: function employmentEndAfterJoining(v) {
          return !v || !this.joiningDate || v >= this.joiningDate;
        },
        message: 'Employment end date cannot be before the joining date.',
      },
    },
    // Institute-internal notes — only readable/writable with tutor.view_sensitive_fields; never shown otherwise.
    internalNotes: { type: String, trim: true, default: '', maxlength: [2000, 'Internal notes cannot exceed 2000 characters'] },

    // Lifecycle
    status: { type: String, enum: Object.values(TUTOR_STATUS), default: TUTOR_STATUS.ACTIVE },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Account-linking foundation (docs/modules/module-11/ARCHITECTURE.md §6) — set ONLY by the explicit link action, never on create/update.
    linkedUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    linkedAt:     { type: Date, default: null },
    linkedBy:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // DERIVED (see tutor/derive.js) — never serialized, never accepted from a client
    searchTerms: { type: [String], default: [], select: false },

    // Audit
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'tutors',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// The database-level guarantee: a tutor code identifies one tutor of one institute.
tutorSchema.index({ instituteId: 1, tutorCode: 1 }, { unique: true, name: 'idx_tutor_institute_code_unique' });
// At most one tutor record per linked user per institute.
tutorSchema.index(
  { instituteId: 1, linkedUserId: 1 },
  { unique: true, partialFilterExpression: { linkedUserId: { $type: 'objectId' } }, name: 'idx_tutor_institute_linked_user_unique' }
);
// The default list, the status filter and the plan-usage meter.
tutorSchema.index({ instituteId: 1, archivedAt: 1, status: 1, createdAt: -1 }, { name: 'idx_tutor_institute_list' });
// Prefix search by name words / tutor code.
tutorSchema.index({ instituteId: 1, searchTerms: 1 }, { name: 'idx_tutor_institute_search' });

// ─── Hooks ─────────────────────────────────────────────────────────────────────
// Run on document saves (creation). Edits made with findOneAndUpdate go through the service, which applies the same rules with the same helpers.
tutorSchema.pre('validate', function enforceTutorRules() {
  // At least one way to reach the tutor.
  if (!this.phone && !this.email) this.invalidate('phone', 'Provide a phone number or an email address.');

  // Derived values.
  this.searchTerms = searchTermsFor(this);
});

// ─── Plugins ───────────────────────────────────────────────────────────────────
tutorSchema.plugin(tenantScope);

const Tutor = mongoose.model('Tutor', tutorSchema);

module.exports = Tutor;
module.exports.TUTOR_STATUS = TUTOR_STATUS;
module.exports.OCCUPYING_STATUSES = OCCUPYING_STATUSES;
module.exports.EMPLOYMENT_TYPES = EMPLOYMENT_TYPES;
module.exports.MAX_EXPERTISE_SUBJECTS = MAX_EXPERTISE_SUBJECTS;
