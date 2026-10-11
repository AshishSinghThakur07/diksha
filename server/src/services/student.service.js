// server/src/services/student.service.js
// Student business logic.  Route → Controller → Service → Model → MongoDB
//
// EVERY exported function takes the AccessContext first and authorizes before touching data. Controllers cannot skip a check because they never
// decide anything. Order of checks, chosen so nothing is revealed to a caller who may not know it:
//   1. the role holds the permission at all                       (403)
//   2. the student exists inside the caller's tenant + branch scope  (404 otherwise — existence is never confirmed)
//   3. the permission on that student's branch and its status       (403 with a reason code)
//   4. the record is not archived                                   (409)
//   5. input validation                                             (400)
//   6. the plan (only when a seat is taken)                          (403)
//   7. the write, with the status pinned in the filter               (409 on a duplicate or a concurrent change)
//   8. the audit event
//
// A student's institute comes from the session, never from the request; its branch is immutable; its status changes only through the lifecycle.

const mongoose = require('mongoose');
const Student = require('../models/Student');
const Branch = require('../models/Branch');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { MAX_ENROLLMENTS, ENDED_STATUSES } = Student;
const { loadScopedBranch } = require('./branch.policy');
const { canTransition, isReinstatement, endsEnrollment } = require('../student/lifecycle');
const { searchTermsFor, dedupeKeyFor, isoDay } = require('../student/derive');
const { assertStudentCapacity, enforceStudentLimitAfterWrite } = require('../student/capacity');
const { recordStudentEvent } = require('../student/events');
const { toStudentDTO, toStudentListItem, canSeeSensitive } = require('./student.dto');
const { studentScopeFilter, loadScopedStudent, assertAllowed, assertNotArchived, mapWriteError } = require('./student.policy');
const { parse, SENSITIVE_FIELDS, updateStudentSchema, changeStatusSchema, archiveSchema, listQuerySchema } = require('../validators/student.validator');

const SORTS = {
  admissionDate:     { admissionDate: 1 },
  '-admissionDate':  { admissionDate: -1 },
  name:              { firstName: 1, lastName: 1 },
  '-name':           { firstName: -1, lastName: -1 },
  admissionNumber:   { admissionNumber: 1 },
  '-admissionNumber': { admissionNumber: -1 },
};

const staleError = () => AppError.conflict('This student was changed by someone else. Reload and try again.', { code: 'STALE_STUDENT' });

/** The branches of one page of students (at most 50 ids): name and code for the rows. */
const loadBranchMap = async (access, students) => {
  const ids = [...new Set(students.map((s) => String(s.branchId)))];
  if (ids.length === 0) return new Map();
  const rows = await Branch.find({ _id: { $in: ids } }).byTenant(access.instituteId).select('name code status').limit(50).lean();
  return new Map(rows.map((b) => [String(b._id), b]));
};

// ─── list ─────────────────────────────────────────────────────────────────────
const listStudents = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.STUDENT_READ);
  const { status, branch, sort, page, limit } = parse(listQuerySchema, query);

  // The scope filter comes first and cannot be widened by anything below: a branch the caller may not see is a 404, not an empty list.
  const and = [studentScopeFilter(access), { archivedAt: null }];
  if (status) and.push({ status });
  if (branch) {
    await loadScopedBranch(access, branch);
    and.push({ branchId: branch });
  }
  const filter = { $and: and };

  const [students, total] = await Promise.all([
    Student.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Student.countDocuments(filter).byTenant(access.instituteId),
  ]);
  const branches = await loadBranchMap(access, students);
  const sensitive = canSeeSensitive(access);

  return {
    students: students.map((s) => toStudentListItem(s, branches.get(String(s.branchId)) || null, { sensitive })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

// ─── get ──────────────────────────────────────────────────────────────────────
const getStudent = async (access, id) => {
  assertAllowed(access, PERMISSIONS.STUDENT_READ);
  const { student, branch } = await loadScopedStudent(access, id);
  assertAllowed(access, PERMISSIONS.STUDENT_READ, branch);
  return toStudentDTO(student, access, branch);
};

// ─── update ───────────────────────────────────────────────────────────────────
const flatten = (prefix, obj) => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [`${prefix}.${k}`, v]));

/** The names of the fields whose value would actually change (no-op edits write nothing and record nothing). */
const changedFieldNames = (student, input) => {
  const names = [];
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (key === 'address') {
      for (const [part, v] of Object.entries(value)) if (((student.address && student.address[part]) || '') !== v) names.push(`address.${part}`);
    } else if (key === 'dateOfBirth') {
      if (isoDay(student.dateOfBirth) !== isoDay(value)) names.push(key);
    } else if (key === 'gender') {
      if ((student.gender || null) !== value) names.push(key);
    } else if ((student[key] || '') !== value) {
      names.push(key);
    }
  }
  return names;
};

const updateStudent = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.STUDENT_UPDATE); // a role that may never update → 403 before anything else
  const { student, branch } = await loadScopedStudent(access, id);
  assertAllowed(access, PERMISSIONS.STUDENT_UPDATE, branch);
  assertNotArchived(student);
  const input = parse(updateStudentSchema, body);

  // Personal details are read AND changed only with student.view_sensitive_fields.
  const touchesSensitive = SENSITIVE_FIELDS.some((f) => input[f] !== undefined);
  if (touchesSensitive && !canSeeSensitive(access)) throw AppError.forbidden('You do not have permission to change personal details.');

  const { address, ...scalars } = input;
  const merged = { ...student, ...scalars };
  if (!merged.phone && !merged.email) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { phone: 'Provide a phone number or an email address.' },
    });
  }

  const changed = changedFieldNames(student, input);
  if (changed.length === 0) return toStudentDTO(student, access, branch); // nothing to change: no write, no event, no new updatedAt

  const $set = {
    ...scalars,
    ...flatten('address', address),
    searchTerms: searchTermsFor(merged),
    dedupeKey: dedupeKeyFor(merged),
    updatedBy: access.userId,
  };

  let updated;
  try {
    // archivedAt: null in the filter — an archive that landed in the meantime makes this match nothing instead of editing a retired record.
    updated = await Student.findOneAndUpdate({ _id: student._id, archivedAt: null }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw staleError();

  await recordStudentEvent(access, updated, { type: 'STUDENT_UPDATED', fields: changed });
  return toStudentDTO(updated, access, branch);
};

// ─── status ───────────────────────────────────────────────────────────────────
/**
 * Change a student's status through the lifecycle (student/lifecycle.js). Enrolled → completed / withdrawn closes the open enrollment;
 * completed / withdrawn → active (reinstating) opens a new one and takes a plan seat again, so it is capacity-checked before and verified after.
 * Both halves of a change are ONE findOneAndUpdate: the status and the enrollment can never disagree.
 */
const changeStudentStatus = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.STUDENT_MANAGE_STATUS);
  const { student, branch } = await loadScopedStudent(access, id);
  assertAllowed(access, PERMISSIONS.STUDENT_MANAGE_STATUS, branch);
  assertNotArchived(student);
  const input = parse(changeStatusSchema, body);

  const from = student.status;
  const to = input.status;
  if (!canTransition(from, to)) {
    throw AppError.conflict(`A ${from} student cannot be changed to ${to}.`, { code: 'INVALID_TRANSITION' });
  }

  const reinstating = isReinstatement(from, to);
  if (reinstating) {
    await assertStudentCapacity(access);
    if ((student.enrollments || []).length >= MAX_ENROLLMENTS) {
      throw AppError.conflict('This student has reached the maximum number of enrollments.', { code: 'TOO_MANY_ENROLLMENTS' });
    }
  }

  const now = clock.now();
  const reason = input.reason || '';
  let update;
  let options = { new: true, runValidators: true };
  let enrollmentId = null;

  if (endsEnrollment(from, to)) {
    update = {
      $set: {
        status: to,
        updatedBy: access.userId,
        'enrollments.$[open].endedAt': now,
        'enrollments.$[open].endedBy': access.userId,
        'enrollments.$[open].endReason': to,
        'enrollments.$[open].note': reason,
      },
    };
    options = { ...options, arrayFilters: [{ 'open.endedAt': null }] };
  } else if (reinstating) {
    enrollmentId = new mongoose.Types.ObjectId();
    update = {
      $set: { status: to, updatedBy: access.userId },
      $push: { enrollments: { _id: enrollmentId, branchId: student.branchId, startedAt: now, startedBy: access.userId, note: reason } },
    };
  } else {
    update = { $set: { status: to, updatedBy: access.userId } };
  }

  // The status in the filter pins the one we validated against: a concurrent change makes this match nothing.
  const updated = await Student.findOneAndUpdate({ _id: student._id, status: from, archivedAt: null }, update, options)
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  if (reinstating) {
    await enforceStudentLimitAfterWrite(access, () =>
      Student.updateOne({ _id: student._id }, { $set: { status: from }, $pull: { enrollments: { _id: enrollmentId } } }).byTenant(access.instituteId)
    );
  }

  await recordStudentEvent(access, updated, { type: 'STUDENT_STATUS_CHANGED', fromStatus: from, toStatus: to, reason });
  return toStudentDTO(updated, access, branch);
};

// ─── archive ──────────────────────────────────────────────────────────────────
/**
 * Archive a completed or withdrawn student: hidden from the default list, read-only, never counted against the plan, and its duplicate key is
 * released. Nothing is deleted. An enrolled student must first be completed or withdrawn, so "hidden" never means "still attending".
 */
const archiveStudent = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.STUDENT_ARCHIVE);
  const { student, branch } = await loadScopedStudent(access, id);
  assertAllowed(access, PERMISSIONS.STUDENT_ARCHIVE, branch);
  assertNotArchived(student);
  const input = parse(archiveSchema, body);

  if (!ENDED_STATUSES.includes(student.status)) {
    throw AppError.conflict('Only a completed or withdrawn student can be archived. Change the status first.', { code: 'NOT_ENDED' });
  }

  const updated = await Student.findOneAndUpdate(
    { _id: student._id, status: student.status, archivedAt: null },
    { $set: { archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId, dedupeKey: null } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw staleError();

  await recordStudentEvent(access, updated, { type: 'STUDENT_ARCHIVED', reason: input.reason || '' });
  return toStudentDTO(updated, access, branch);
};

module.exports = { listStudents, getStudent, updateStudent, changeStudentStatus, archiveStudent };
