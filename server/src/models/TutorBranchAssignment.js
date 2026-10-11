// server/src/models/TutorBranchAssignment.js
// Tutor ↔ Branch association — an explicit many-to-many join (docs/modules/module-11/ARCHITECTURE.md §4, DATA_MODEL.md §5).
//
// A tutor record may be assigned to ZERO, ONE or SEVERAL branches of the SAME institute at once (unlike Student, which has one immutable
// branchId). The row's existence IS the fact: there is no status field here — removing an assignment deletes the row; the service records
// the fact that it happened in TutorEvent (ids and a timestamp only), not by soft-deleting this row.
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.

const mongoose = require('mongoose');
const Branch = require('./Branch');
const tenantScope = require('../utils/schema/tenantScope');

const tutorBranchAssignmentSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    tutorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tutor',
      required: [true, 'Tutor is required'],
      immutable: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      required: [true, 'Branch is required'],
      immutable: true,
    },
    assignedAt: { type: Date, required: true, default: () => new Date() },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  },
  {
    timestamps: true,
    collection: 'tutor_branch_assignments',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// The database-level duplicate-assignment guard.
tutorBranchAssignmentSchema.index({ instituteId: 1, tutorId: 1, branchId: 1 }, { unique: true, name: 'idx_tutor_branch_assignment_unique' });
// "which branches is this tutor assigned to"
tutorBranchAssignmentSchema.index({ instituteId: 1, tutorId: 1 }, { name: 'idx_tutor_branch_assignment_tutor' });
// "which tutors are assigned to this branch"
tutorBranchAssignmentSchema.index({ instituteId: 1, branchId: 1 }, { name: 'idx_tutor_branch_assignment_branch' });

// ─── Hooks ─────────────────────────────────────────────────────────────────────
// The branch must belong to the SAME institute as the assignment (MongoDB has no foreign keys; this is the check that stands in for one).
// The service also re-validates this within the caller's own scope (loadScopedBranch) BEFORE calling create — this is a second, defence-in-depth
// guard against any future caller of the model that forgets to.
tutorBranchAssignmentSchema.pre('validate', async function enforceSameInstitute() {
  if (this.isNew && this.instituteId && this.branchId) {
    const branch = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!branch) this.invalidate('branchId', 'Branch not found in this institute.');
  }
});

// ─── Plugins ───────────────────────────────────────────────────────────────────
tutorBranchAssignmentSchema.plugin(tenantScope);

const TutorBranchAssignment = mongoose.model('TutorBranchAssignment', tutorBranchAssignmentSchema);

module.exports = TutorBranchAssignment;
