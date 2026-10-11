// server/src/models/StudentGuardian.js
// The parent–student RELATIONSHIP. A normalized join, not embedded on either Student (Module 09, unmodified) or
// Parent: a student can have many guardians, a guardian can have many students, and the relationship has its own
// lifecycle (it can be unlinked and re-linked) independent of either party's own record.
//
// Nothing here duplicates Student or Parent profile data — only the two ids and the relationship's own fields.
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare its tenant.
// "Unlinking" sets status to UNLINKED rather than deleting the row, preserving relationship history.

const mongoose = require('mongoose');
const Student = require('./Student');
const Parent = require('./Parent');
const { auditFields } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');

const RELATIONSHIP_TYPES = Object.freeze(['MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'OTHER_GUARDIAN']);

const GUARDIAN_LINK_STATUS = Object.freeze({
  ACTIVE:   'active',
  UNLINKED: 'unlinked',
});

const studentGuardianSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student is required'],
      immutable: true,
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Parent',
      required: [true, 'Parent is required'],
      immutable: true,
    },

    relationshipType: { type: String, enum: RELATIONSHIP_TYPES, required: [true, 'Relationship type is required'] },
    isPrimary:          { type: Boolean, default: false },
    isEmergencyContact: { type: Boolean, default: false },

    status: { type: String, enum: Object.values(GUARDIAN_LINK_STATUS), default: GUARDIAN_LINK_STATUS.ACTIVE },
    unlinkedAt: { type: Date, default: null },
    unlinkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'student_guardians',
  }
);

// At most one ACTIVE relationship between the same student and parent (re-linking after an unlink is allowed:
// the partial filter only counts active rows).
studentGuardianSchema.index(
  { instituteId: 1, studentId: 1, parentId: 1 },
  { unique: true, partialFilterExpression: { status: GUARDIAN_LINK_STATUS.ACTIVE }, name: 'idx_guardian_link_unique_active' }
);
// At most one ACTIVE primary guardian per student — the database-level guarantee for the primary-guardian rule.
studentGuardianSchema.index(
  { instituteId: 1, studentId: 1, isPrimary: 1 },
  {
    unique: true,
    partialFilterExpression: { isPrimary: true, status: GUARDIAN_LINK_STATUS.ACTIVE },
    name: 'idx_guardian_primary_unique_active',
  }
);
studentGuardianSchema.index({ instituteId: 1, parentId: 1, status: 1 }, { name: 'idx_guardian_parent_students' });
studentGuardianSchema.index({ instituteId: 1, studentId: 1, status: 1 }, { name: 'idx_guardian_student_guardians' });

studentGuardianSchema.pre('validate', async function enforceGuardianRules() {
  // Both ends of the relationship must belong to the SAME institute as this row (MongoDB has no foreign keys;
  // this check stands in for one — same pattern as Student.branchId in server/src/models/Student.js).
  if (this.isNew && this.instituteId) {
    if (this.studentId) {
      const student = await Student.exists({ _id: this.studentId }).byTenant(this.instituteId);
      if (!student) this.invalidate('studentId', 'Student not found in this institute.');
    }
    if (this.parentId) {
      const parent = await Parent.exists({ _id: this.parentId }).byTenant(this.instituteId);
      if (!parent) this.invalidate('parentId', 'Parent not found in this institute.');
    }
  }

  if (this.status === GUARDIAN_LINK_STATUS.UNLINKED && !this.unlinkedAt) this.unlinkedAt = new Date();
});

studentGuardianSchema.plugin(tenantScope);

const StudentGuardian = mongoose.model('StudentGuardian', studentGuardianSchema);

module.exports = StudentGuardian;
module.exports.RELATIONSHIP_TYPES = RELATIONSHIP_TYPES;
module.exports.GUARDIAN_LINK_STATUS = GUARDIAN_LINK_STATUS;
