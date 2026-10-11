// server/src/services/guardian.service.js
// Parent–student relationship business logic. The STUDENT is the scope anchor (see
// docs/modules/module-10/AUTHORIZATION.md): every relationship operation reloads the student through Module 09's
// own, UNCHANGED `loadScopedStudent` (tenant + branch scope, branch-status gate), and reloads the parent through
// Module 10's `loadScopedParent` (tenant scope only — a parent has no branch).
//
// A client-supplied studentId/parentId is never trusted — both are always reloaded before any write.

const StudentGuardian = require('../models/StudentGuardian');
const Parent = require('../models/Parent');
const Student = require('../models/Student');
const Branch = require('../models/Branch');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { loadScopedStudent, assertAllowed, studentScopeFilter } = require('./student.policy');
const { loadScopedParent, assertAllowed: assertParentAllowed, assertNotArchived: assertParentNotArchived } = require('./parent.policy');
const { toParentListItem, canSeeSensitive } = require('./parent.dto');
const { recordParentEvent } = require('../parent/events');
const {
  parse,
  objectIdSchema,
  linkGuardianSchema,
  updateGuardianRelationshipSchema,
  unlinkGuardianSchema,
} = require('../validators/parent.validator');

const { GUARDIAN_LINK_STATUS } = StudentGuardian;

const staleError = () => AppError.conflict('This relationship was changed by someone else. Reload and try again.', { code: 'STALE_RELATIONSHIP' });

const mapGuardianWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.isPrimary !== undefined) {
      return AppError.conflict('This student already has a primary guardian. Make them the secondary guardian first, or remove the existing primary designation.', {
        code: 'PRIMARY_GUARDIAN_EXISTS',
      });
    }
    if (pattern.parentId !== undefined) {
      return AppError.conflict('This parent is already linked to this student.', { code: 'DUPLICATE_RELATIONSHIP' });
    }
  }
  return err;
};

const toRelationshipDTO = (rel) => ({
  id: String(rel._id),
  studentId: String(rel.studentId),
  parentId: String(rel.parentId),
  relationshipType: rel.relationshipType,
  isPrimary: rel.isPrimary,
  isEmergencyContact: rel.isEmergencyContact,
  status: rel.status,
  createdAt: rel.createdAt,
  updatedAt: rel.updatedAt,
});

/** A relationship within the caller's tenant AND belonging to the given (already scope-checked) student. */
const loadScopedRelationship = async (access, studentId, relationshipId) => {
  parse(objectIdSchema, relationshipId);
  const rel = await StudentGuardian.findOne({ _id: relationshipId, studentId }).byTenant(access.instituteId).lean();
  if (!rel) throw AppError.notFound('Relationship not found.');
  return rel;
};

// ─── link ─────────────────────────────────────────────────────────────────────
const linkParentToStudent = async (access, studentId, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS);
  const { student, branch } = await loadScopedStudent(access, studentId);
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS, branch);

  const input = parse(linkGuardianSchema, { ...body, studentId: String(student._id) });
  const parent = await loadScopedParent(access, input.parentId);
  assertParentNotArchived(parent);

  let rel;
  try {
    rel = await StudentGuardian.create({
      instituteId: access.instituteId,
      studentId: student._id,
      parentId: parent._id,
      relationshipType: input.relationshipType,
      isPrimary: input.isPrimary,
      isEmergencyContact: input.isEmergencyContact,
      createdBy: access.userId,
    });
  } catch (err) {
    throw mapGuardianWriteError(err);
  }

  const subject = { parentId: parent._id, studentId: student._id, relationshipId: rel._id };
  await recordParentEvent(access, subject, { type: 'GUARDIAN_LINKED', relationshipType: rel.relationshipType });
  if (rel.isPrimary) await recordParentEvent(access, subject, { type: 'PRIMARY_GUARDIAN_CHANGED', relationshipType: rel.relationshipType });

  return toRelationshipDTO(rel.toObject());
};

// ─── update ───────────────────────────────────────────────────────────────────
const updateGuardianRelationship = async (access, studentId, relationshipId, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS);
  const { student, branch } = await loadScopedStudent(access, studentId);
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS, branch);

  const rel = await loadScopedRelationship(access, student._id, relationshipId);
  if (rel.status !== GUARDIAN_LINK_STATUS.ACTIVE) {
    throw AppError.conflict('This relationship has been unlinked and is read-only.', { code: 'RELATIONSHIP_UNLINKED' });
  }

  const input = parse(updateGuardianRelationshipSchema, body);
  const changed = Object.keys(input).filter((k) => input[k] !== undefined && rel[k] !== input[k]);
  if (changed.length === 0) return toRelationshipDTO(rel);

  const wasPrimary = rel.isPrimary;
  let updated;
  try {
    updated = await StudentGuardian.findOneAndUpdate(
      { _id: rel._id, status: GUARDIAN_LINK_STATUS.ACTIVE },
      { $set: { ...input, updatedBy: access.userId } },
      { new: true, runValidators: true }
    )
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapGuardianWriteError(err);
  }
  if (!updated) throw staleError();

  const subject = { parentId: rel.parentId, studentId: student._id, relationshipId: rel._id };
  await recordParentEvent(access, subject, { type: 'GUARDIAN_RELATIONSHIP_UPDATED', relationshipType: updated.relationshipType, fields: changed });
  if (!wasPrimary && updated.isPrimary) {
    await recordParentEvent(access, subject, { type: 'PRIMARY_GUARDIAN_CHANGED', relationshipType: updated.relationshipType });
  }
  return toRelationshipDTO(updated);
};

// ─── unlink ───────────────────────────────────────────────────────────────────
const unlinkParentFromStudent = async (access, studentId, relationshipId, body) => {
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS);
  const { student, branch } = await loadScopedStudent(access, studentId);
  assertAllowed(access, PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS, branch);

  const rel = await loadScopedRelationship(access, student._id, relationshipId);
  if (rel.status !== GUARDIAN_LINK_STATUS.ACTIVE) {
    throw AppError.conflict('This relationship is already unlinked.', { code: 'RELATIONSHIP_UNLINKED' });
  }
  const input = parse(unlinkGuardianSchema, body);

  const updated = await StudentGuardian.findOneAndUpdate(
    { _id: rel._id, status: GUARDIAN_LINK_STATUS.ACTIVE },
    { $set: { status: GUARDIAN_LINK_STATUS.UNLINKED, unlinkedAt: clock.now(), unlinkedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordParentEvent(access, { parentId: rel.parentId, studentId: student._id, relationshipId: rel._id }, {
    type: 'GUARDIAN_UNLINKED',
    relationshipType: rel.relationshipType,
    reason: input.reason || '',
  });
  return toRelationshipDTO(updated);
};

// ─── reads ────────────────────────────────────────────────────────────────────
const getStudentGuardians = async (access, studentId) => {
  assertAllowed(access, PERMISSIONS.PARENT_READ);
  const { student, branch } = await loadScopedStudent(access, studentId);
  assertAllowed(access, PERMISSIONS.PARENT_READ, branch);

  const rels = await StudentGuardian.find({ studentId: student._id, status: GUARDIAN_LINK_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();
  const parents = await Parent.find({ _id: { $in: rels.map((r) => r.parentId) } }).byTenant(access.instituteId).lean();
  const byId = new Map(parents.map((p) => [String(p._id), p]));
  const sensitive = canSeeSensitive(access);

  return rels.map((r) => ({ ...toRelationshipDTO(r), parent: byId.has(String(r.parentId)) ? toParentListItem(byId.get(String(r.parentId)), { sensitive }) : null }));
};

const getParentStudents = async (access, parentId) => {
  assertParentAllowed(access, PERMISSIONS.PARENT_READ);
  const parent = await loadScopedParent(access, parentId);

  const rels = await StudentGuardian.find({ parentId: parent._id, status: GUARDIAN_LINK_STATUS.ACTIVE }).byTenant(access.instituteId).lean();
  if (rels.length === 0) return [];

  // Only students the caller may see (the scope anchor stays the student, not the parent): a branch-scoped
  // caller listing a parent's children never learns about a sibling branch's child, even though the Parent row
  // itself was readable institute-wide.
  const visibleFilter = { $and: [{ _id: { $in: rels.map((r) => r.studentId) } }, studentScopeFilter(access)] };
  const students = await Student.find(visibleFilter).byTenant(access.instituteId).lean();
  const branches = await Branch.find({ _id: { $in: [...new Set(students.map((s) => String(s.branchId)))] } })
    .byTenant(access.instituteId)
    .select('name code')
    .lean();
  const branchById = new Map(branches.map((b) => [String(b._id), b]));
  const relByStudent = new Map(rels.map((r) => [String(r.studentId), r]));

  return students.map((s) => {
    const rel = relByStudent.get(String(s._id));
    const b = branchById.get(String(s.branchId)) || null;
    return {
      relationship: { id: String(rel._id), relationshipType: rel.relationshipType, isPrimary: rel.isPrimary, isEmergencyContact: rel.isEmergencyContact },
      student: {
        id: String(s._id),
        admissionNumber: s.admissionNumber,
        fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' '),
        status: s.status,
        branch: b ? { id: String(b._id), name: b.name, code: b.code } : null,
      },
    };
  });
};

module.exports = { linkParentToStudent, updateGuardianRelationship, unlinkParentFromStudent, getStudentGuardians, getParentStudents };
