// server/src/services/attendance.scope.js
// Multi-tenant, branch-level, and tutor-assignment scope helpers + DTO hydration for Attendance Management.

const AttendanceSession = require('../models/AttendanceSession');
const AttendanceEvent = require('../models/AttendanceEvent');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const AcademicSession = require('../models/AcademicSession');
const Student = require('../models/Student');
const Timetable = require('../models/Timetable');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { ROLES } = require('../authorization/roles');
const { decide, REASONS, batchScopeFilter } = require('../authorization/accessContext');
const { TIMETABLE_STATUS } = require('../models/Timetable');
const { summarizeRecords } = require('../attendance/calculations');

const fullNameOf = (p) =>
  [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ').trim();

const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (decision.allowed) return;

  switch (decision.reason) {
    case REASONS.OUT_OF_SCOPE:
      throw AppError.notFound('Branch not found.');
    case REASONS.BRANCH_SUSPENDED:
      throw AppError.forbidden('This branch is suspended. Only institute administrators can modify its attendance records.', {
        code: 'BRANCH_SUSPENDED',
      });
    case REASONS.BRANCH_ARCHIVED:
      throw AppError.forbidden('This branch is archived and read-only.', {
        code: 'BRANCH_ARCHIVED',
      });
    default:
      throw AppError.forbidden();
  }
};

/**
 * Resolve active Tutor profile, assigned branches, and assigned batches for a TUTOR caller.
 * Non-tutor roles receive `{ isTutor: false }`.
 */
const loadTutorScopeForUser = async (access) => {
  if (access.role !== ROLES.TUTOR) {
    return { isTutor: false, linked: false, tutor: null, assignedBranchIds: [], assignedBatchIds: [] };
  }

  const tutor = await Tutor.findOne({
    linkedUserId: access.userId,
    archivedAt: null,
    status: 'active',
  })
    .byTenant(access.instituteId)
    .select('_id firstName middleName lastName specialization')
    .lean();

  if (!tutor) {
    return { isTutor: true, linked: false, tutor: null, assignedBranchIds: [], assignedBatchIds: [] };
  }

  const assignments = await TutorBranchAssignment.find({
    tutorId: tutor._id,
  })
    .byTenant(access.instituteId)
    .select('branchId')
    .lean();

  const assignedBranchIds = assignments.map((a) => String(a.branchId));
  if (!assignedBranchIds.length) {
    return { isTutor: true, linked: true, tutor, assignedBranchIds: [], assignedBatchIds: [] };
  }

  const batches = await Batch.find({
    'tutors.tutorId': tutor._id,
    branchId: { $in: assignedBranchIds },
    archivedAt: null,
    status: 'active',
  })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();

  return {
    isTutor: true,
    linked: true,
    tutor,
    assignedBranchIds,
    assignedBatchIds: batches.map((b) => String(b._id)),
  };
};

/**
 * Load a Batch within the caller's tenant + branch scope, enforcing Tutor assignment if caller is TUTOR.
 */
const loadAuthorizedBatch = async (access, batchId, { allowArchived = false, permission = null } = {}) => {
  const conditions = [{ _id: batchId }, batchScopeFilter(access)];
  if (!allowArchived) conditions.push({ archivedAt: null });

  const batch = await Batch.findOne({ $and: conditions })
    .byTenant(access.instituteId)
    .lean();

  if (!batch) throw AppError.notFound('Batch not found.');

  const branch = await Branch.findOne({ _id: batch.branchId })
    .byTenant(access.instituteId)
    .select('instituteId status name code')
    .lean();
  if (permission) {
    assertAllowed(access, permission, branch);
  }

  const tutorScope = await loadTutorScopeForUser(access);
  if (tutorScope.isTutor) {
    if (!tutorScope.linked) {
      throw AppError.forbidden('Your teacher profile is not linked or active.', {
        code: 'TUTOR_PROFILE_NOT_LINKED',
      });
    }
    if (!tutorScope.assignedBatchIds.includes(String(batch._id))) {
      throw AppError.forbidden('You are only permitted to access attendance for your assigned batches.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
  }

  return { batch, branch, tutorScope };
};

/**
 * Load an active AttendanceSession inside caller scope, enforcing Tutor batch ownership if TUTOR.
 */
const loadAuthorizedSession = async (access, sessionId, { includeEvents = false, permission = null } = {}) => {
  const session = await AttendanceSession.findOne({
    $and: [{ _id: sessionId, archivedAt: null }, batchScopeFilter(access)],
  })
    .byTenant(access.instituteId)
    .lean();

  if (!session) throw AppError.notFound('Attendance session not found.');

  const branch = await Branch.findOne({ _id: session.branchId })
    .byTenant(access.instituteId)
    .select('instituteId status name code')
    .lean();
  if (permission) {
    assertAllowed(access, permission, branch);
  }

  const tutorScope = await loadTutorScopeForUser(access);
  if (tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.includes(String(session.batchId))) {
      throw AppError.forbidden('You are not assigned to this attendance session batch.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
  }

  let events = [];
  if (includeEvents) {
    events = await AttendanceEvent.find({ sessionId: session._id })
      .byTenant(access.instituteId)
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
  }

  return { session, branch, tutorScope, events };
};

/**
 * Validate cross-reference documents inside the institute (Timetable, Subject, Tutor, AcademicSession).
 */
const validateSessionReferences = async (access, batch, input) => {
  let academicSessionId = input.academicSessionId ?? null;
  let subjectId = input.subjectId ?? null;
  let teacherId = input.teacherId ?? null;
  const timetableEntryId = input.timetableEntryId ?? null;

  if (timetableEntryId) {
    const tt = await Timetable.findOne({ _id: timetableEntryId })
      .byTenant(access.instituteId)
      .lean();
    if (!tt) throw AppError.notFound('Timetable entry not found.');
    if (String(tt.batchId) !== String(batch._id)) {
      throw AppError.badRequest('Timetable entry does not belong to the selected batch.', {
        code: 'TIMETABLE_BATCH_MISMATCH',
      });
    }
    if (tt.status !== TIMETABLE_STATUS.ACTIVE) {
      throw AppError.badRequest('Timetable entry must be active to take attendance.', {
        code: 'TIMETABLE_INACTIVE',
      });
    }
    if (!academicSessionId && tt.academicSessionId) academicSessionId = tt.academicSessionId;
    if (!subjectId && tt.subjectId) subjectId = tt.subjectId;
    if (!teacherId && tt.teacherId) teacherId = tt.teacherId;
  }

  if (academicSessionId) {
    const ok = await AcademicSession.exists({ _id: academicSessionId, archivedAt: null })
      .byTenant(access.instituteId);
    if (!ok) throw AppError.notFound('Academic session not found.');
  } else {
    const currentSession = await AcademicSession.findOne({
      isCurrent: true,
      status: 'active',
      archivedAt: null,
    })
      .byTenant(access.instituteId)
      .select('_id')
      .lean();
    if (currentSession) academicSessionId = currentSession._id;
  }

  if (subjectId) {
    const ok = await Subject.exists({ _id: subjectId, archivedAt: null })
      .byTenant(access.instituteId);
    if (!ok) throw AppError.notFound('Subject not found.');
  }

  if (teacherId) {
    const tutor = await Tutor.findOne({ _id: teacherId, archivedAt: null })
      .byTenant(access.instituteId)
      .select('_id status')
      .lean();
    if (!tutor) throw AppError.notFound('Teacher not found.');
    if (tutor.status !== 'active') {
      throw AppError.badRequest('Selected teacher is not active.', { code: 'TEACHER_NOT_ACTIVE' });
    }
    const assignedToBranch = await TutorBranchAssignment.exists({
      tutorId: tutor._id,
      branchId: batch.branchId,
    }).byTenant(access.instituteId);
    if (!assignedToBranch) {
      throw AppError.badRequest('Selected teacher is not assigned to this batch’s branch.', {
        code: 'TEACHER_BRANCH_MISMATCH',
      });
    }
    const batchTutorSet = new Set((batch.tutors || []).map((t) => String(t.tutorId)));
    if (!batchTutorSet.has(String(tutor._id))) {
      throw AppError.badRequest('Selected teacher is not assigned to this batch.', {
        code: 'TEACHER_NOT_ASSIGNED_TO_BATCH',
      });
    }
  }

  return { timetableEntryId, academicSessionId, subjectId, teacherId };
};

/**
 * Write an immutable AttendanceEvent entry. Never fails silently on programmer errors.
 */
const recordAttendanceEvent = async (
  access,
  session,
  { type, changedStudentIds = [], changedCount = 0, fromStatus = null, toStatus = null, reason = '' }
) =>
  AttendanceEvent.create({
    instituteId: access.instituteId,
    branchId: session.branchId,
    sessionId: session._id,
    batchId: session.batchId,
    dateKey: session.dateKey,
    type,
    actorId: access.userId,
    actorRole: access.role,
    changedStudentIds: changedStudentIds.slice(0, 500),
    changedCount,
    fromStatus,
    toStatus,
    reason,
  });

/**
 * Hydrate an array of AttendanceSession rows into full DTOs with Batch, Branch, Subject,
 * Teacher, Timetable, Student metadata, and exact summary counts.
 */
const hydrateSessionDTOs = async (instituteId, rows, { includeRecords = true } = {}) => {
  if (!rows.length) return [];

  const batchIds = [...new Set(rows.map((r) => String(r.batchId)))];
  const branchIds = [...new Set(rows.map((r) => String(r.branchId)))];
  const subjectIds = [...new Set(rows.map((r) => r.subjectId).filter(Boolean).map(String))];
  const teacherIds = [...new Set(rows.map((r) => r.teacherId).filter(Boolean).map(String))];
  const sessionIds = [...new Set(rows.map((r) => r.academicSessionId).filter(Boolean).map(String))];
  const timetableIds = [...new Set(rows.map((r) => r.timetableEntryId).filter(Boolean).map(String))];
  const studentIds = includeRecords
    ? [...new Set(rows.flatMap((r) => (r.records || []).map((rec) => String(rec.studentId))))]
    : [];
  const userIds = [
    ...new Set([
      ...rows.flatMap((r) => [r.createdBy, r.updatedBy, r.markedBy, r.finalizedBy].filter(Boolean).map(String)),
      ...(includeRecords
        ? rows.flatMap((r) => (r.records || []).flatMap((rec) => [rec.markedBy, rec.updatedBy].filter(Boolean).map(String)))
        : []),
    ]),
  ];

  const [batches, branches, subjects, tutors, academicSessions, timetables, students, users] = await Promise.all([
    Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode').lean(),
    Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean(),
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    teacherIds.length ? Tutor.find({ _id: { $in: teacherIds } }).byTenant(instituteId).select('firstName middleName lastName specialization').lean() : [],
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
    timetableIds.length ? Timetable.find({ _id: { $in: timetableIds } }).byTenant(instituteId).select('dayOfWeek startTime endTime room title').lean() : [],
    studentIds.length ? Student.find({ _id: { $in: studentIds } }).byTenant(instituteId).select('firstName middleName lastName admissionNumber status').lean() : [],
    userIds.length ? User.find({ _id: { $in: userIds }, instituteId }).select('fullName role').lean() : [],
  ]);

  const userMap = new Map(users.map((u) => [String(u._id), { id: String(u._id), fullName: u.fullName, role: u.role }]));
  const userRef = (id) => (id ? userMap.get(String(id)) || { id: String(id), fullName: 'Staff user', role: '' } : null);

  const batchMap = new Map(batches.map((b) => [String(b._id), { id: String(b._id), name: b.name, batchCode: b.batchCode }]));
  const branchMap = new Map(branches.map((b) => [String(b._id), { id: String(b._id), name: b.name, code: b.code }]));
  const subjectMap = new Map(subjects.map((s) => [String(s._id), { id: String(s._id), name: s.name, subjectCode: s.subjectCode }]));
  const tutorMap = new Map(tutors.map((t) => [String(t._id), { id: String(t._id), fullName: fullNameOf(t), specialization: t.specialization || '' }]));
  const academicMap = new Map(academicSessions.map((s) => [String(s._id), { id: String(s._id), name: s.name, sessionCode: s.sessionCode }]));
  const timetableMap = new Map(timetables.map((tt) => [String(tt._id), {
    id: String(tt._id),
    dayOfWeek: tt.dayOfWeek,
    startTime: tt.startTime,
    endTime: tt.endTime,
    room: tt.room || '',
    title: tt.title || '',
  }]));
  const studentMap = new Map(students.map((st) => [String(st._id), {
    id: String(st._id),
    fullName: fullNameOf(st),
    admissionNumber: st.admissionNumber,
    status: st.status,
  }]));

  return rows.map((r) => {
    const summary = summarizeRecords(r.records || [], {
      lateCountsAsPresent: r.lateCountsAsPresent !== false,
    });

    const dto = {
      id: String(r._id),
      instituteId: String(r.instituteId),
      branchId: String(r.branchId),
      branch: branchMap.get(String(r.branchId)) || null,
      batchId: String(r.batchId),
      batch: batchMap.get(String(r.batchId)) || null,
      academicSessionId: r.academicSessionId ? String(r.academicSessionId) : null,
      academicSession: r.academicSessionId ? academicMap.get(String(r.academicSessionId)) || null : null,
      timetableEntryId: r.timetableEntryId ? String(r.timetableEntryId) : null,
      timetableEntry: r.timetableEntryId ? timetableMap.get(String(r.timetableEntryId)) || null : null,
      subjectId: r.subjectId ? String(r.subjectId) : null,
      subject: r.subjectId ? subjectMap.get(String(r.subjectId)) || null : null,
      teacherId: r.teacherId ? String(r.teacherId) : null,
      teacher: r.teacherId ? tutorMap.get(String(r.teacherId)) || null : null,
      attendanceDate: r.attendanceDate,
      dateKey: r.dateKey,
      sessionStatus: r.sessionStatus,
      lateCountsAsPresent: r.lateCountsAsPresent !== false,
      notes: r.notes || '',
      summary,
      createdBy: r.createdBy ? String(r.createdBy) : null,
      createdByUser: userRef(r.createdBy),
      updatedBy: r.updatedBy ? String(r.updatedBy) : null,
      updatedByUser: userRef(r.updatedBy),
      markedBy: r.markedBy ? String(r.markedBy) : null,
      markedByUser: userRef(r.markedBy),
      markedAt: r.markedAt || null,
      finalizedBy: r.finalizedBy ? String(r.finalizedBy) : null,
      finalizedByUser: userRef(r.finalizedBy),
      finalizedAt: r.finalizedAt || null,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };

    if (includeRecords) {
      dto.records = (r.records || []).map((rec) => {
        const sid = String(rec.studentId);
        return {
          id: String(rec._id),
          studentId: sid,
          student: studentMap.get(sid) || null,
          status: rec.status,
          remarks: rec.remarks || '',
          markedBy: rec.markedBy ? String(rec.markedBy) : null,
          markedByUser: userRef(rec.markedBy),
          markedAt: rec.markedAt || null,
          updatedBy: rec.updatedBy ? String(rec.updatedBy) : null,
          updatedByUser: userRef(rec.updatedBy),
          updatedAt: rec.updatedAt || null,
        };
      });
    }

    return dto;
  });
};

module.exports = {
  fullNameOf,
  assertAllowed,
  loadTutorScopeForUser,
  loadAuthorizedBatch,
  loadAuthorizedSession,
  validateSessionReferences,
  recordAttendanceEvent,
  hydrateSessionDTOs,
};
