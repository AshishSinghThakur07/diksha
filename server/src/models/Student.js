// server/src/models/Student.js
// A student RECORD managed by an institute. It is NOT an authentication account: no password, no login, no `userId`.
//
//   Institute → Branch → Student (one document: profile + status + embedded enrollment history)
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.
// Atomicity: the enrollment history is EMBEDDED, so admitting a student (student + first enrollment) and changing a status (status + closing /
// opening an enrollment) are single-document writes — atomic in MongoDB, with no multi-document transaction (the project's databases are
// standalone) and no application-level "rollback" for the pair. See docs/modules/module-09/ARCHITECTURE.md §5.
//
// Only data the product needs is stored. Never stored: credentials, identity-document or government numbers, medical data, guardian details
// (Module 10), documents (no storage provider), fees / attendance / exam data (later modules).

const mongoose = require('mongoose');
const Branch = require('./Branch');
const { auditFields, phoneValidator, emailValidator } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');
const { searchTermsFor, dedupeKeyFor } = require('../student/derive');

// ─── Controlled vocabulary ─────────────────────────────────────────────────────
const STUDENT_STATUS = Object.freeze({
  ACTIVE:    'active',
  INACTIVE:  'inactive',
  SUSPENDED: 'suspended',
  COMPLETED: 'completed',
  WITHDRAWN: 'withdrawn',
});

/** Statuses of a student who is still ENROLLED: an open enrollment exists and a plan seat is occupied. */
const OCCUPYING_STATUSES = Object.freeze([STUDENT_STATUS.ACTIVE, STUDENT_STATUS.INACTIVE, STUDENT_STATUS.SUSPENDED]);
/** Statuses of a student whose enrollment has ENDED: no open enrollment, no plan seat. */
const ENDED_STATUSES = Object.freeze([STUDENT_STATUS.COMPLETED, STUDENT_STATUS.WITHDRAWN]);

const GENDERS = Object.freeze(['male', 'female', 'other']);
const END_REASONS = Object.freeze(['completed', 'withdrawn']);

const PINCODE_REGEX = /^\d{6}$/;
const MAX_ENROLLMENTS = 50;
const EARLIEST_BIRTH = new Date('1900-01-01T00:00:00.000Z');
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight UTC of the given instant: dates here are calendar days, not moments. */
const startOfUtcDay = (value = new Date()) => {
  const d = new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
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
      message: 'PIN code must be 6 digits.',
    } },
    country: { type: String, trim: true, default: 'India', maxlength: 100 },
  },
  { _id: false }
);

// One period of enrollment. A student has exactly one OPEN period while enrolled (active / inactive / suspended), none when completed / withdrawn.
const enrollmentSchema = new mongoose.Schema({
  branchId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true },
  startedAt: { type: Date, required: true, default: () => new Date() },
  startedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  endedAt:   { type: Date, default: null },
  endedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  endReason: { type: String, enum: [...END_REASONS, null], default: null },
  note:      { type: String, trim: true, default: '', maxlength: 200 },
});

// ─── Student schema ────────────────────────────────────────────────────────────
const studentSchema = new mongoose.Schema(
  {
    // Tenant and branch ownership — required, never reassigned (a branch transfer is a later, enrollment-aware operation)
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch is required'],
      immutable: true,
    },

    // Identity — assigned by the server, unique per institute (unique index below)
    admissionNumber: {
      type: String,
      required: [true, 'Admission number is required'],
      trim: true,
      immutable: true,
      maxlength: [30, 'Admission number cannot exceed 30 characters'],
    },
    firstName:  { type: String, required: [true, 'First name is required'], trim: true, minlength: [1, 'First name is required'], maxlength: [60, 'First name cannot exceed 60 characters'] },
    middleName: { type: String, trim: true, default: '', maxlength: [60, 'Middle name cannot exceed 60 characters'] },
    lastName:   { type: String, trim: true, default: '', maxlength: [60, 'Last name cannot exceed 60 characters'] },

    // Personal and contact data (all optional except that a phone or an e-mail is required) — SENSITIVE, see docs/modules/module-09/PRIVACY.md
    dateOfBirth: {
      type: Date,
      default: null,
      validate: {
        validator: (v) => v === null || v === undefined || (v >= EARLIEST_BIRTH && v <= new Date()),
        message: 'Date of birth must be a past date after 1900.',
      },
    },
    gender: { type: String, enum: [...GENDERS, null], default: null },
    email:  { type: String, trim: true, lowercase: true, default: '', validate: emailValidator },
    phone:  { type: String, trim: true, default: '', validate: phoneValidator },
    address: { type: addressSchema, default: () => ({}) },

    // Academic information the product needs now (no courses, batches or subjects — later modules)
    grade:      { type: String, trim: true, default: '', maxlength: [50, 'Grade cannot exceed 50 characters'] },
    schoolName: { type: String, trim: true, default: '', maxlength: [150, 'School name cannot exceed 150 characters'] },

    // Lifecycle
    status: { type: String, enum: Object.values(STUDENT_STATUS), default: STUDENT_STATUS.ACTIVE },
    admissionDate: {
      type: Date,
      required: [true, 'Admission date is required'],
      default: () => startOfUtcDay(),
      validate: {
        // up to one day ahead absorbs time zones ahead of UTC (an institute entering "today" shortly after local midnight)
        validator: (v) => v <= new Date(Date.now() + DAY_MS),
        message: 'Admission date cannot be in the future.',
      },
    },
    enrollments: {
      type: [enrollmentSchema],
      default: [],
      validate: { validator: (v) => v.length <= MAX_ENROLLMENTS, message: `A student cannot have more than ${MAX_ENROLLMENTS} enrollments.` },
    },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // DERIVED (see student/derive.js) — never serialized, never accepted from a client
    searchTerms: { type: [String], default: [], select: false },
    dedupeKey:   { type: String, default: null, select: false },

    // Audit
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'students',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// The database-level guarantee: an admission number identifies one student of one institute.
studentSchema.index({ instituteId: 1, admissionNumber: 1 }, { unique: true, name: 'idx_student_institute_admission_unique' });
// Duplicate prevention under concurrency: at most one non-archived student per derived key (a string) in an institute.
studentSchema.index(
  { instituteId: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } }, name: 'idx_student_institute_dedupe_unique' }
);
// The default list, the status filter and the plan-usage meter.
studentSchema.index({ instituteId: 1, archivedAt: 1, status: 1, admissionDate: -1 }, { name: 'idx_student_institute_list' });
// Branch-scoped list and the branch filter.
studentSchema.index({ instituteId: 1, branchId: 1, archivedAt: 1, status: 1, admissionDate: -1 }, { name: 'idx_student_branch_list' });
// Prefix search by name words / admission number.
studentSchema.index({ instituteId: 1, searchTerms: 1 }, { name: 'idx_student_institute_search' });

// ─── Hooks ─────────────────────────────────────────────────────────────────────
// Run on document saves (admission). Edits made with findOneAndUpdate go through the service, which applies the same rules with the same helpers.
studentSchema.pre('validate', async function enforceStudentRules() {
  // The branch must belong to the SAME institute (MongoDB has no foreign keys; this is the check that stands in for one).
  if (this.isNew && this.instituteId && this.branchId) {
    const branch = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!branch) this.invalidate('branchId', 'Branch not found in this institute.');
  }

  // At least one way to reach the student (relaxable once guardian contacts exist — Module 10).
  if (!this.phone && !this.email) this.invalidate('phone', 'Provide a phone number or an email address.');

  // An enrolled student always has the opening enrollment, whichever code path created the record.
  if (this.isNew && this.enrollments.length === 0 && OCCUPYING_STATUSES.includes(this.status) && this.branchId) {
    this.enrollments.push({ branchId: this.branchId, startedAt: new Date(), startedBy: this.createdBy || null });
  }

  // Invariant: an enrolled student has exactly one open enrollment, an ended one has none.
  const open = this.enrollments.filter((e) => !e.endedAt).length;
  if (OCCUPYING_STATUSES.includes(this.status) && open !== 1) this.invalidate('enrollments', 'An enrolled student must have exactly one open enrollment.');
  if (ENDED_STATUSES.includes(this.status) && open !== 0) this.invalidate('enrollments', 'A completed or withdrawn student cannot have an open enrollment.');

  // Derived values.
  this.searchTerms = searchTermsFor(this);
  this.dedupeKey = dedupeKeyFor(this);
});

// ─── Plugins ───────────────────────────────────────────────────────────────────
studentSchema.plugin(tenantScope);

const Student = mongoose.model('Student', studentSchema);

module.exports = Student;
module.exports.STUDENT_STATUS = STUDENT_STATUS;
module.exports.OCCUPYING_STATUSES = OCCUPYING_STATUSES;
module.exports.ENDED_STATUSES = ENDED_STATUSES;
module.exports.GENDERS = GENDERS;
module.exports.END_REASONS = END_REASONS;
module.exports.MAX_ENROLLMENTS = MAX_ENROLLMENTS;
module.exports.startOfUtcDay = startOfUtcDay;
