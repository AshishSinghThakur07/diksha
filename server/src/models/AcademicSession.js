// server/src/models/AcademicSession.js
// An academic session (academic year / term) owned by an institute — e.g. "2025-26".
//
//   Institute → AcademicSession   (institute-wide, the normal case: branchId is null)
//   Institute → Branch → AcademicSession   (a branch-specific calendar: branchId is set — rare, optional)
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its
// tenant (see utils/schema/tenantScope.js). `branchId`, when present, is immutable and validated against the
// SAME institute (MongoDB has no foreign keys; this is the check that stands in for one).
//
// Historical integrity (docs/modules/module-14/DATA_MODEL.md §5): a session is never deleted. Ending its use
// is a status change to `archived`; the document, its dates, its code and its audit trail survive forever.
//
// Integration contract for later modules (12 — Batch, 13 — Course/Subject, a verified 09 — Student): this
// model does not reference any of them. Its `_id` is exposed as `sessionId` in every DTO so a LATER module
// can add its own `sessionId` field that points here — the other side of that relationship is intentionally
// not built here (Modules 12/13 do not exist yet; Module 09 is unverified — see ARCHITECTURE.md §1).

const mongoose = require('mongoose');
const Branch = require('./Branch');
const { auditFields } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');

// ─── Controlled vocabulary ─────────────────────────────────────────────────────
const SESSION_STATUS = Object.freeze({
  UPCOMING:  'upcoming',
  ACTIVE:    'active',
  COMPLETED: 'completed',
  ARCHIVED:  'archived',
});

/** Statuses a session can be "current" FROM. Only an active session may be marked current (see service). */
const LIVE_STATUSES = Object.freeze([SESSION_STATUS.ACTIVE]);
const TERMINAL_STATUSES = Object.freeze([SESSION_STATUS.ARCHIVED]);

// 2–30 chars; letters, digits, spaces and - / . — e.g. "2025-26", "Session 2025/26", "Summer 2026"
const SESSION_CODE_REGEX = /^[A-Za-z0-9](?:[A-Za-z0-9 ./-]{0,28}[A-Za-z0-9])?$/;

// ─── Session schema ─────────────────────────────────────────────────────────────
const academicSessionSchema = new mongoose.Schema(
  {
    // Tenant ownership — required, never reassigned.
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    // Optional branch scope — null means institute-wide (the default, and the common case). Immutable once
    // set: a branch-scoped session cannot later be reassigned to another branch or widened to institute-wide.
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
      immutable: true,
    },

    name: {
      type: String,
      required: [true, 'Session name is required'],
      trim: true,
      minlength: [1, 'Session name is required'],
      maxlength: [100, 'Session name cannot exceed 100 characters'],
    },
    // Identity — unique per institute, immutable (the code is how other modules will reference a session
    // in conversation and in reports; it cannot be allowed to drift or be reused).
    sessionCode: {
      type: String,
      required: [true, 'Session code is required'],
      trim: true,
      immutable: true,
      maxlength: [30, 'Session code cannot exceed 30 characters'],
      validate: { validator: (v) => SESSION_CODE_REGEX.test(v), message: 'Session code may contain letters, digits, spaces, hyphens, dots and slashes (2-30 characters).' },
    },
    description: { type: String, trim: true, default: '', maxlength: [500, 'Description cannot exceed 500 characters'] },

    startDate: { type: Date, required: [true, 'Start date is required'] },
    endDate:   { type: Date, required: [true, 'End date is required'] },

    status:    { type: String, enum: Object.values(SESSION_STATUS), default: SESSION_STATUS.UPCOMING },
    // At most one session per institute may have isCurrent === true — enforced by the partial unique index
    // below AND re-checked by the service (see academicSession.service.js §switchCurrentSession).
    isCurrent: { type: Boolean, default: false },

    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'academic_sessions',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// Identity: a session code names one session of one institute, forever (even once archived — codes are not
// recycled; see DATA_MODEL.md §3 for why this is simpler and safer than freeing the code on archive).
academicSessionSchema.index({ instituteId: 1, sessionCode: 1 }, { unique: true, name: 'idx_session_institute_code_unique' });
// Database-level invariant: at most one CURRENT session per institute. This is the backstop that makes
// switchCurrentSession's two-step, non-transactional update safe under concurrency (see service + DATA_MODEL.md §4).
academicSessionSchema.index(
  { instituteId: 1, isCurrent: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'idx_session_institute_current_unique' }
);
// The default list and the status filter.
academicSessionSchema.index({ instituteId: 1, archivedAt: 1, status: 1, startDate: -1 }, { name: 'idx_session_institute_list' });
// Branch-scoped list.
academicSessionSchema.index({ instituteId: 1, branchId: 1, archivedAt: 1, startDate: -1 }, { name: 'idx_session_branch_list' });

// ─── Hooks ─────────────────────────────────────────────────────────────────────
academicSessionSchema.pre('validate', async function enforceSessionRules() {
  // The branch, when given, must belong to the SAME institute.
  if (this.isNew && this.instituteId && this.branchId) {
    const branch = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!branch) this.invalidate('branchId', 'Branch not found in this institute.');
  }

  // Date rule (section 4C): the end date can never be before the start date. Equal dates are allowed
  // (a one-day session is unusual but not invalid — the rule under test is "end >= start", not "end > start").
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date cannot be before the start date.');
  }

  // Invariant: only an ACTIVE session may be current; everything else (including a freshly-created one, and
  // one that just transitioned away from active) must have isCurrent === false. The service clears this flag
  // atomically as part of any status change away from `active` — this hook is the last line of defence.
  if (this.isCurrent && !LIVE_STATUSES.includes(this.status)) {
    this.invalidate('isCurrent', 'Only an active session can be the current session.');
  }

  // Invariant: an archived session is immutable in substance — this hook only stops a corrupt isCurrent;
  // the service additionally refuses any update to an archived session before it ever builds a write.
  if (TERMINAL_STATUSES.includes(this.status) && this.isCurrent) {
    this.invalidate('isCurrent', 'An archived session cannot be current.');
  }
});

// ─── Plugins ───────────────────────────────────────────────────────────────────
academicSessionSchema.plugin(tenantScope);

const AcademicSession = mongoose.model('AcademicSession', academicSessionSchema);

module.exports = AcademicSession;
module.exports.SESSION_STATUS = SESSION_STATUS;
module.exports.LIVE_STATUSES = LIVE_STATUSES;
module.exports.TERMINAL_STATUSES = TERMINAL_STATUSES;
module.exports.SESSION_CODE_REGEX = SESSION_CODE_REGEX;
