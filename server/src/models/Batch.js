// server/src/models/Batch.js
// A BATCH groups students of one branch under zero or more tutors for instruction. It does not own a timetable, attendance,
// fees or exams (later modules), and it does not reference a course/subject or an academic session: Module 13 (Course &
// Subject) and Module 14 (Academic Session) are not yet verified, so those associations stay out of this schema entirely
// rather than existing as speculative, unverified fields. See docs/modules/module-12/ARCHITECTURE.md §1.
//
//   Institute → Branch → Batch (one document: definition + embedded student roster + embedded tutor roster)
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.
// Rosters are EMBEDDED (not a join collection) so enrolling/removing a student or tutor is a single atomic document write,
// the same pattern as Student's embedded enrollment history — see docs/modules/module-09/ARCHITECTURE.md §5.
//
// Tutor assignment is a TEMPORARY, documented contract: there is no Tutor domain (Module 11 has no code on any branch at
// the time this was written). A "tutor" here is any User holding an ACTIVE Membership of role TUTOR granting this batch's
// branch — verified by the service at assignment time, never trusted from the request. See
// docs/modules/module-12/ARCHITECTURE.md §2 for exactly what must be re-verified once Module 11 ships.

const mongoose = require('mongoose');
const Branch = require('./Branch');
const { auditFields } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');

// ─── Controlled vocabulary ─────────────────────────────────────────────────────
const BATCH_STATUS = Object.freeze({
  ACTIVE:   'active',
  ARCHIVED: 'archived',
});

const BATCH_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9-]{0,18}[A-Z0-9])?$/;
const MAX_STUDENTS_PER_BATCH = 500; // a structural ceiling, independent of (and always ≥) the batch's own `capacity`
const MAX_TUTORS_PER_BATCH = 20;

/** Midnight UTC of the given instant: start/end dates here are calendar days, not moments. */
const startOfUtcDay = (value = new Date()) => {
  const d = new Date(value);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
};

// ─── Sub-schemas ───────────────────────────────────────────────────────────────
// One enrolled student. No student fields are duplicated here — only the reference and who/when added it.
const batchStudentSchema = new mongoose.Schema(
  {
    studentId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    enrolledAt: { type: Date, required: true, default: () => new Date() },
    enrolledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

// One assigned tutor. See the module-level note above: this is a User reference, not a Tutor-domain reference.
const batchTutorSchema = new mongoose.Schema(
  {
    tutorId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    assignedAt: { type: Date, required: true, default: () => new Date() },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { _id: false }
);

// ─── Batch schema ──────────────────────────────────────────────────────────────
const batchSchema = new mongoose.Schema(
  {
    // Tenant and branch ownership — required, never reassigned (moving a batch to another branch is a later, roster-aware operation)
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

    name: {
      type: String,
      required: [true, 'Batch name is required'],
      trim: true,
      minlength: [2, 'Batch name must be at least 2 characters'],
      maxlength: [150, 'Batch name cannot exceed 150 characters'],
    },
    // Identity — unique within the branch; immutable once set (like an admission number, it is how staff refer to the batch)
    batchCode: {
      type: String,
      required: [true, 'Batch code is required'],
      trim: true,
      uppercase: true,
      immutable: true,
      maxlength: [20, 'Batch code cannot exceed 20 characters'],
      validate: { validator: (v) => BATCH_CODE_REGEX.test(v), message: 'Batch code must be 1–20 characters: letters or digits, with hyphens allowed inside.' },
    },
    description: { type: String, trim: true, default: '', maxlength: [1000, 'Description cannot exceed 1000 characters'] },

    capacity: {
      type: Number,
      default: null,
      validate: { validator: (v) => v === null || (Number.isInteger(v) && v >= 1 && v <= MAX_STUDENTS_PER_BATCH), message: `Capacity must be a whole number between 1 and ${MAX_STUDENTS_PER_BATCH}.` },
    },
    startDate: { type: Date, default: null },
    endDate:   { type: Date, default: null },

    status: { type: String, enum: Object.values(BATCH_STATUS), default: BATCH_STATUS.ACTIVE },

    students: {
      type: [batchStudentSchema],
      default: [],
      validate: { validator: (v) => v.length <= MAX_STUDENTS_PER_BATCH, message: `A batch cannot have more than ${MAX_STUDENTS_PER_BATCH} students.` },
    },
    tutors: {
      type: [batchTutorSchema],
      default: [],
      validate: { validator: (v) => v.length <= MAX_TUTORS_PER_BATCH, message: `A batch cannot have more than ${MAX_TUTORS_PER_BATCH} tutors.` },
    },

    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    // Audit
    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'batches',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// The database-level guarantee: a batch code identifies one batch of one branch (spec: "unique within the correct
// institute/branch scope" — a branch can never belong to a different institute, so institute+branch+code is the key).
batchSchema.index({ instituteId: 1, branchId: 1, batchCode: 1 }, { unique: true, name: 'idx_batch_branch_code_unique' });
// The default list, the status filter.
batchSchema.index({ instituteId: 1, branchId: 1, archivedAt: 1, status: 1, createdAt: -1 }, { name: 'idx_batch_branch_list' });
// "Which batches is this student in" / "this tutor in" — institute-scoped lookups into the embedded rosters.
batchSchema.index({ instituteId: 1, 'students.studentId': 1 }, { name: 'idx_batch_institute_student' });
batchSchema.index({ instituteId: 1, 'tutors.tutorId': 1 }, { name: 'idx_batch_institute_tutor' });

// ─── Hooks ─────────────────────────────────────────────────────────────────────
batchSchema.pre('validate', async function enforceBatchRules() {
  // The branch must belong to the SAME institute (MongoDB has no foreign keys; this is the check that stands in for one).
  if (this.isNew && this.instituteId && this.branchId) {
    const branch = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!branch) this.invalidate('branchId', 'Branch not found in this institute.');
  }

  if (this.startDate) this.startDate = startOfUtcDay(this.startDate);
  if (this.endDate) this.endDate = startOfUtcDay(this.endDate);
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date cannot be before the start date.');
  }

  // Capacity is also checked atomically by the service at enrollment time (concurrent requests); this is the
  // last-resort structural guarantee for any other write path (e.g. a direct $set of `capacity` below the roster size).
  if (this.capacity !== null && this.capacity !== undefined && this.students.length > this.capacity) {
    this.invalidate('capacity', 'Capacity cannot be lower than the number of students already enrolled.');
  }

  // No duplicate student or tutor in the roster — belt-and-suspenders alongside the service's atomic $ne filter.
  const studentIds = this.students.map((s) => String(s.studentId));
  if (new Set(studentIds).size !== studentIds.length) this.invalidate('students', 'A student cannot be enrolled twice in the same batch.');
  const tutorIds = this.tutors.map((t) => String(t.tutorId));
  if (new Set(tutorIds).size !== tutorIds.length) this.invalidate('tutors', 'A tutor cannot be assigned twice to the same batch.');
});

// ─── Plugins ───────────────────────────────────────────────────────────────────
batchSchema.plugin(tenantScope);

const Batch = mongoose.model('Batch', batchSchema);

module.exports = Batch;
module.exports.BATCH_STATUS = BATCH_STATUS;
module.exports.BATCH_CODE_REGEX = BATCH_CODE_REGEX;
module.exports.MAX_STUDENTS_PER_BATCH = MAX_STUDENTS_PER_BATCH;
module.exports.MAX_TUTORS_PER_BATCH = MAX_TUTORS_PER_BATCH;
module.exports.startOfUtcDay = startOfUtcDay;
