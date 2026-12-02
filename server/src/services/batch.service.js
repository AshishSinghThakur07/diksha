// server/src/services/batch.service.js
// Batch business logic.  Route → Controller → Service → Model → MongoDB
//
// EVERY exported function takes the AccessContext first and authorizes before touching data, same order as
// student.service.js:
//   1. the role holds the permission at all                        (403)
//   2. the batch exists inside the caller's tenant + branch scope     (404 otherwise — existence is never confirmed)
//   3. the permission on that batch's branch and its status           (403 with a reason code)
//   4. the batch is not archived (for writes)                         (409)
//   5. input validation                                               (400)
//   6. the write, with duplicate/capacity enforced ATOMICALLY in the filter (409 on conflict)
//
// A batch's institute and branch come from the session / the verified branch, never from the request; both are immutable.
//
// Student enrollment integrates with the Module 09 Student model and tutor assignment integrates with the Module 11
// Tutor model + TutorBranchAssignment via `batch/tutorContract.js`.

const mongoose = require('mongoose');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const Tutor = require('../models/Tutor');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { batchScopeFilter } = require('../authorization/accessContext');
const { loadScopedBranch } = require('./branch.policy');
const { loadSubscriptionContext, planLimitError } = require('../subscription/gating');
const { loadScopedStudent } = require('./student.policy');
const { loadVerifiedTutor } = require('../batch/tutorContract');
const { fullName: tutorFullName } = require('./tutor.dto');
const { MAX_TUTORS_PER_BATCH } = require('../models/Batch');
const { OCCUPYING_STATUSES } = require('../models/Student');
const { toBatchDTO, toBatchListItem } = require('./batch.dto');
const { loadScopedBatch, assertAllowed, assertNotArchived, mapWriteError } = require('./batch.policy');
const {
  parse, createBatchSchema, updateBatchSchema, archiveBatchSchema, enrollStudentSchema, assignTutorSchema, listQuerySchema,
} = require('../validators/batch.validator');

const SORTS = {
  createdAt:   { createdAt: 1 },
  '-createdAt': { createdAt: -1 },
  name:        { name: 1 },
  '-name':     { name: -1 },
  batchCode:   { batchCode: 1 },
  '-batchCode': { batchCode: -1 },
};

const staleError = () => AppError.conflict('This batch was changed by someone else. Reload and try again.', { code: 'STALE_BATCH' });

const loadBranchMap = async (access, batches) => {
  const Branch = require('../models/Branch');
  const ids = [...new Set(batches.map((b) => String(b.branchId)))];
  if (ids.length === 0) return new Map();
  const rows = await Branch.find({ _id: { $in: ids } }).byTenant(access.instituteId).select('name code status').limit(50).lean();
  return new Map(rows.map((b) => [String(b._id), b]));
};

/** Resolve display names for a batch's roster (Student / Tutor lookups). */
const loadRosterRefs = async (access, batch) => {
  const studentIds = (batch.students || []).map((s) => s.studentId);
  const tutorIds = (batch.tutors || []).map((t) => t.tutorId);

  const [students, tutors] = await Promise.all([
    studentIds.length
      ? Student.find({ _id: { $in: studentIds } }).byTenant(access.instituteId).select('firstName middleName lastName').lean()
      : [],
    tutorIds.length
      ? Tutor.find({ _id: { $in: tutorIds } }).byTenant(access.instituteId).select('firstName middleName lastName').lean()
      : [],
  ]);

  const studentMap = new Map(students.map((s) => [String(s._id), { name: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ') }]));
  const tutorMap = new Map(tutors.map((t) => [String(t._id), { name: tutorFullName(t) }]));
  return { students: studentMap, tutors: tutorMap };
};

// ─── list ─────────────────────────────────────────────────────────────────────
const listBatches = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.BATCH_READ);
  const { status, branch, sort, page, limit } = parse(listQuerySchema, query);

  const and = [batchScopeFilter(access)];
  if (status) and.push({ status });
  if (branch) {
    await loadScopedBranch(access, branch);
    and.push({ branchId: branch });
  }
  const filter = { $and: and };

  const [batches, total] = await Promise.all([
    Batch.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Batch.countDocuments(filter).byTenant(access.instituteId),
  ]);
  const branches = await loadBranchMap(access, batches);

  return {
    batches: batches.map((b) => toBatchListItem(b, branches.get(String(b.branchId)) || null)),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

// ─── get ──────────────────────────────────────────────────────────────────────
const getBatch = async (access, id) => {
  assertAllowed(access, PERMISSIONS.BATCH_READ);
  const { batch, branch } = await loadScopedBatch(access, id);
  assertAllowed(access, PERMISSIONS.BATCH_READ, branch);
  const refs = await loadRosterRefs(access, batch);
  return toBatchDTO(batch, access, branch, refs);
};

// ─── create ───────────────────────────────────────────────────────────────────
const createBatch = async (access, body) => {
  assertAllowed(access, PERMISSIONS.BATCH_CREATE);
  const input = parse(createBatchSchema, body);

  const branch = await loadScopedBranch(access, input.branchId);
  assertAllowed(access, PERMISSIONS.BATCH_CREATE, branch);

  const doc = {
    instituteId: access.instituteId,
    branchId: branch._id,
    createdBy: access.userId,
    updatedBy: access.userId,
    name: input.name,
    batchCode: input.batchCode,
    description: input.description || '',
    capacity: input.capacity ?? null,
    startDate: input.startDate || null,
    endDate: input.endDate || null,
    status: 'active',
    students: [],
    tutors: [],
  };

  let created;
  try {
    created = await Batch.db.transactionForCollection('batches', async () => {
      const subscription = await loadSubscriptionContext(access.instituteId);
      const limit = subscription.plan ? subscription.entitlements['batches.max'].limit : null;
      if (limit !== null) {
        const used = await Batch.countDocuments({ archivedAt: null }).byTenant(access.instituteId);
        if (used >= limit) throw planLimitError('batches.max', limit, used);
      }
      return Batch.create(doc);
    });
  } catch (err) {
    throw mapWriteError(err);
  }

  const batch = created.toObject();
  return toBatchDTO(batch, access, branch, { students: new Map(), tutors: new Map() });
};

// ─── update ───────────────────────────────────────────────────────────────────
const updateBatch = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.BATCH_UPDATE);
  const { batch, branch } = await loadScopedBatch(access, id);
  assertAllowed(access, PERMISSIONS.BATCH_UPDATE, branch);
  assertNotArchived(batch);
  const input = parse(updateBatchSchema, body);

  if (input.capacity !== undefined && input.capacity !== null && input.capacity < (batch.students || []).length) {
    throw AppError.conflict('Capacity cannot be lower than the number of students already enrolled.', { code: 'CAPACITY_BELOW_ROSTER' });
  }

  const $set = { updatedBy: access.userId };
  for (const key of ['name', 'description', 'capacity', 'startDate', 'endDate']) {
    if (input[key] !== undefined) $set[key] = input[key];
  }

  let updated;
  try {
    updated = await Batch.findOneAndUpdate({ _id: batch._id, archivedAt: null }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw staleError();

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

// ─── archive ──────────────────────────────────────────────────────────────────
const archiveBatch = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.BATCH_ARCHIVE);
  const { batch, branch } = await loadScopedBatch(access, id);
  assertAllowed(access, PERMISSIONS.BATCH_ARCHIVE, branch);
  assertNotArchived(batch);
  parse(archiveBatchSchema, body);

  const updated = await Batch.findOneAndUpdate(
    { _id: batch._id, archivedAt: null },
    { $set: { status: 'archived', archivedAt: new Date(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

// ─── student enrollment ────────────────────────────────────────────────────────
/**
 * Enroll a student. permission → batch scope → not archived → validate → student scope (Module 09, caller's own
 * branch grants) → same branch as the batch → currently enrolled (not withdrawn/completed) → ONE atomic update that
 * re-checks "not already enrolled" and "under capacity" in its filter, so two concurrent requests for the last seat
 * can never both succeed.
 */
const enrollStudent = async (access, batchId, body) => {
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_STUDENTS);
  const { batch, branch } = await loadScopedBatch(access, batchId);
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_STUDENTS, branch);
  assertNotArchived(batch);
  const { studentId } = parse(enrollStudentSchema, body);

  const { student } = await loadScopedStudent(access, studentId); // 404 outside the caller's tenant / branch scope
  if (String(student.branchId) !== String(batch.branchId)) {
    throw AppError.badRequest('This student belongs to a different branch than this batch.', { code: 'BRANCH_MISMATCH' });
  }
  if (student.archivedAt || !OCCUPYING_STATUSES.includes(student.status)) {
    throw AppError.conflict('Only a currently enrolled student can be added to a batch.', { code: 'STUDENT_NOT_ACTIVE' });
  }
  if ((batch.students || []).some((s) => String(s.studentId) === String(studentId))) {
    throw AppError.conflict('This student is already enrolled in this batch.', { code: 'DUPLICATE_ENROLLMENT' });
  }
  if (batch.capacity !== null && batch.capacity !== undefined && (batch.students || []).length >= batch.capacity) {
    throw AppError.conflict('This batch is at capacity.', { code: 'BATCH_FULL' });
  }

  const studentObjectId = new mongoose.Types.ObjectId(studentId);
  const updated = await Batch.findOneAndUpdate(
    {
      _id: batch._id,
      archivedAt: null,
      'students.studentId': { $ne: studentObjectId },
      $expr: { $or: [{ $eq: ['$capacity', null] }, { $lt: [{ $size: '$students' }, '$capacity'] }] },
    },
    {
      $push: { students: { studentId: studentObjectId, enrolledAt: new Date(), enrolledBy: access.userId } },
      $set: { updatedBy: access.userId },
    },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This batch changed (full, or the student was just added). Reload and try again.', { code: 'STALE_BATCH' });

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

const removeStudent = async (access, batchId, studentId) => {
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_STUDENTS);
  const { batch, branch } = await loadScopedBatch(access, batchId);
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_STUDENTS, branch);
  assertNotArchived(batch);
  if (!/^[a-f\d]{24}$/i.test(String(studentId))) throw AppError.badRequest('Invalid id.');

  if (!(batch.students || []).some((s) => String(s.studentId) === String(studentId))) {
    throw AppError.notFound('This student is not enrolled in this batch.');
  }

  const updated = await Batch.findOneAndUpdate(
    { _id: batch._id, archivedAt: null },
    { $pull: { students: { studentId } }, $set: { updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

// ─── tutor assignment ──────────────────────────────────────────────────────────
/**
 * Assign a tutor. permission → batch scope → not archived → validate → verify the tutor against the TEMPORARY
 * contract (batch/tutorContract.js — see its header) → ONE atomic update that re-checks "not already assigned" and
 * the roster ceiling in its filter.
 */
const assignTutor = async (access, batchId, body) => {
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_TUTORS);
  const { batch, branch } = await loadScopedBatch(access, batchId);
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_TUTORS, branch);
  assertNotArchived(batch);
  const { tutorId } = parse(assignTutorSchema, body);

  await loadVerifiedTutor(access, branch, tutorId); // 404 if not a real, active, branch-granted TUTOR

  if ((batch.tutors || []).some((t) => String(t.tutorId) === String(tutorId))) {
    throw AppError.conflict('This tutor is already assigned to this batch.', { code: 'DUPLICATE_ASSIGNMENT' });
  }
  if ((batch.tutors || []).length >= MAX_TUTORS_PER_BATCH) {
    throw AppError.conflict(`A batch cannot have more than ${MAX_TUTORS_PER_BATCH} tutors.`, { code: 'TOO_MANY_TUTORS' });
  }

  const tutorObjectId = new mongoose.Types.ObjectId(tutorId);
  const updated = await Batch.findOneAndUpdate(
    {
      _id: batch._id,
      archivedAt: null,
      'tutors.tutorId': { $ne: tutorObjectId },
      $expr: { $lt: [{ $size: '$tutors' }, MAX_TUTORS_PER_BATCH] },
    },
    {
      $push: { tutors: { tutorId: tutorObjectId, assignedAt: new Date(), assignedBy: access.userId } },
      $set: { updatedBy: access.userId },
    },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This batch changed. Reload and try again.', { code: 'STALE_BATCH' });

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

const removeTutor = async (access, batchId, tutorId) => {
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_TUTORS);
  const { batch, branch } = await loadScopedBatch(access, batchId);
  assertAllowed(access, PERMISSIONS.BATCH_MANAGE_TUTORS, branch);
  assertNotArchived(batch);
  if (!/^[a-f\d]{24}$/i.test(String(tutorId))) throw AppError.badRequest('Invalid id.');

  if (!(batch.tutors || []).some((t) => String(t.tutorId) === String(tutorId))) {
    throw AppError.notFound('This tutor is not assigned to this batch.');
  }

  const updated = await Batch.findOneAndUpdate(
    { _id: batch._id, archivedAt: null },
    { $pull: { tutors: { tutorId } }, $set: { updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  const refs = await loadRosterRefs(access, updated);
  return toBatchDTO(updated, access, branch, refs);
};

module.exports = {
  listBatches, getBatch, createBatch, updateBatch, archiveBatch,
  enrollStudent, removeStudent, assignTutor, removeTutor,
};
