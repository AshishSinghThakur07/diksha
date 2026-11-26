// server/src/services/timetable.service.js
// Timetable business logic, multi-tenant & branch isolation, conflict detection engine,
// and role-scoped schedule queries (Admin, Batch, Teacher, Student, Parent).

const Timetable = require('../models/Timetable');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Subject = require('../models/Subject');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const AcademicSession = require('../models/AcademicSession');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { decide, branchScopeFilter } = require('../authorization/accessContext');
const { resolveLinkedParentForUser } = require('./parent.policy');
const { DAYS_OF_WEEK, TIMETABLE_STATUS, toMinutes } = require('../models/Timetable');
const {
  parse,
  objectIdSchema,
  createTimetableSchema,
  updateTimetableSchema,
  listTimetablesQuerySchema,
  conflictCheckQuerySchema,
} = require('../validators/timetable.validator');

const DAY_ORDER = Object.fromEntries(DAYS_OF_WEEK.map((d, idx) => [d, idx]));

const assertAllowed = (access, permission, branch = null) => {
  const decision = decide(access, permission, branch);
  if (!decision.allowed) throw AppError.forbidden();
};

const sortEntries = (entries) =>
  [...entries].sort((a, b) => {
    const dayDiff = (DAY_ORDER[a.dayOfWeek] ?? 99) - (DAY_ORDER[b.dayOfWeek] ?? 99);
    if (dayDiff !== 0) return dayDiff;
    return a.startMinutes - b.startMinutes;
  });

const fullNameOf = (p) => [p.firstName, p.middleName, p.lastName].filter(Boolean).join(' ').trim();

// Hydrate referenced Batch, Subject, Tutor, AcademicSession, Branch into clean DTOs
const hydrateTimetableDTOs = async (instituteId, rows) => {
  if (!rows.length) return [];

  const batchIds = [...new Set(rows.map((r) => String(r.batchId)))];
  const branchIds = [...new Set(rows.map((r) => String(r.branchId)))];
  const subjectIds = [...new Set(rows.map((r) => r.subjectId).filter(Boolean).map(String))];
  const teacherIds = [...new Set(rows.map((r) => r.teacherId).filter(Boolean).map(String))];
  const sessionIds = [...new Set(rows.map((r) => r.academicSessionId).filter(Boolean).map(String))];

  const [batches, branches, subjects, tutors, sessions] = await Promise.all([
    Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode').lean(),
    Branch.find({ _id: { $in: branchIds } }).byTenant(instituteId).select('name code').lean(),
    subjectIds.length ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode').lean() : [],
    teacherIds.length ? Tutor.find({ _id: { $in: teacherIds } }).byTenant(instituteId).select('firstName middleName lastName specialization').lean() : [],
    sessionIds.length ? AcademicSession.find({ _id: { $in: sessionIds } }).byTenant(instituteId).select('name sessionCode').lean() : [],
  ]);

  const batchMap = new Map(batches.map((b) => [String(b._id), { id: String(b._id), name: b.name, batchCode: b.batchCode }]));
  const branchMap = new Map(branches.map((b) => [String(b._id), { id: String(b._id), name: b.name, code: b.code }]));
  const subjectMap = new Map(subjects.map((s) => [String(s._id), { id: String(s._id), name: s.name, subjectCode: s.subjectCode }]));
  const tutorMap = new Map(tutors.map((t) => [String(t._id), { id: String(t._id), fullName: fullNameOf(t), specialization: t.specialization || '' }]));
  const sessionMap = new Map(sessions.map((s) => [String(s._id), { id: String(s._id), name: s.name, sessionCode: s.sessionCode }]));

  return sortEntries(rows).map((r) => ({
    id: String(r._id),
    instituteId: String(r.instituteId),
    branchId: String(r.branchId),
    branch: branchMap.get(String(r.branchId)) || null,
    academicSessionId: r.academicSessionId ? String(r.academicSessionId) : null,
    academicSession: r.academicSessionId ? (sessionMap.get(String(r.academicSessionId)) || null) : null,
    batchId: String(r.batchId),
    batch: batchMap.get(String(r.batchId)) || null,
    subjectId: r.subjectId ? String(r.subjectId) : null,
    subject: r.subjectId ? (subjectMap.get(String(r.subjectId)) || null) : null,
    teacherId: r.teacherId ? String(r.teacherId) : null,
    teacher: r.teacherId ? (tutorMap.get(String(r.teacherId)) || null) : null,
    entryType: r.entryType || 'class',
    title: r.title || '',
    room: r.room || '',
    dayOfWeek: r.dayOfWeek,
    startTime: r.startTime,
    endTime: r.endTime,
    startMinutes: r.startMinutes,
    endMinutes: r.endMinutes,
    durationMinutes: r.endMinutes - r.startMinutes,
    description: r.description || '',
    status: r.status,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  }));
};

const loadScopedBatch = async (access, batchId) => {
  const filter = branchScopeFilter(access);
  const batch = await Batch.findOne({ $and: [{ _id: batchId, archivedAt: null }, filter] })
    .byTenant(access.instituteId)
    .lean();
  if (!batch) throw AppError.notFound('Batch not found.');
  return batch;
};

const validateReferences = async (access, { batchId, subjectId, teacherId, academicSessionId }) => {
  const batch = await loadScopedBatch(access, batchId);

  if (academicSessionId) {
    const sessionOk = await AcademicSession.exists({ _id: academicSessionId, archivedAt: null }).byTenant(access.instituteId);
    if (!sessionOk) throw AppError.notFound('Academic session not found.');
  }
  if (subjectId) {
    const subjectOk = await Subject.exists({ _id: subjectId, archivedAt: null }).byTenant(access.instituteId);
    if (!subjectOk) throw AppError.notFound('Subject not found.');
  }
  if (teacherId) {
    const tutorOk = await Tutor.exists({ _id: teacherId, archivedAt: null, status: 'active' }).byTenant(access.instituteId);
    if (!tutorOk) throw AppError.notFound('Teacher not found.');
    const assigned = await TutorBranchAssignment.exists({ tutorId: teacherId, branchId: batch.branchId }).byTenant(access.instituteId);
    if (!assigned) {
      throw AppError.badRequest('Selected teacher is not assigned to this batch branch.', {
        code: 'TEACHER_NOT_ASSIGNED_TO_BRANCH',
      });
    }
  }

  return batch;
};

// ─── Conflict Detection Engine ────────────────────────────────────────────────
const findConflicts = async (instituteId, candidate, excludeId = null) => {
  const startMinutes = toMinutes(candidate.startTime);
  const endMinutes = toMinutes(candidate.endTime);
  if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
    throw AppError.badRequest('End time must be after start time.', { code: 'INVALID_TIME_RANGE' });
  }

  const baseOverlap = {
    dayOfWeek: candidate.dayOfWeek,
    status: TIMETABLE_STATUS.ACTIVE,
    startMinutes: { $lt: endMinutes },
    endMinutes: { $gt: startMinutes },
  };
  if (excludeId) baseOverlap._id = { $ne: excludeId };
  if (candidate.academicSessionId) {
    baseOverlap.$or = [
      { academicSessionId: candidate.academicSessionId },
      { academicSessionId: null },
    ];
  }

  const orTargets = [{ batchId: candidate.batchId }];
  if (candidate.teacherId) orTargets.push({ teacherId: candidate.teacherId });
  const normalizedRoom = (candidate.room || '').trim().toLowerCase();
  if (normalizedRoom && candidate.branchId) {
    orTargets.push({ branchId: candidate.branchId, room: new RegExp(`^${normalizedRoom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
  }

  const overlapping = await Timetable.find({ ...baseOverlap, $or: orTargets })
    .byTenant(instituteId)
    .lean();

  const conflicts = [];
  for (const row of overlapping) {
    if (String(row.batchId) === String(candidate.batchId)) {
      conflicts.push({
        type: 'BATCH_CONFLICT',
        message: `Batch already has a scheduled entry (${row.startTime}–${row.endTime}) on ${row.dayOfWeek}.`,
        conflictingEntryId: String(row._id),
      });
    }
    if (candidate.teacherId && row.teacherId && String(row.teacherId) === String(candidate.teacherId)) {
      conflicts.push({
        type: 'TEACHER_CONFLICT',
        message: `Teacher is already booked (${row.startTime}–${row.endTime}) on ${row.dayOfWeek}.`,
        conflictingEntryId: String(row._id),
      });
    }
    if (normalizedRoom && row.room && row.room.trim().toLowerCase() === normalizedRoom && String(row.branchId) === String(candidate.branchId)) {
      conflicts.push({
        type: 'ROOM_CONFLICT',
        message: `Classroom "${row.room}" is already booked (${row.startTime}–${row.endTime}) on ${row.dayOfWeek}.`,
        conflictingEntryId: String(row._id),
      });
    }
  }

  return conflicts;
};

const assertNoConflicts = async (instituteId, candidate, excludeId = null) => {
  if (candidate.status === TIMETABLE_STATUS.INACTIVE) return;
  const conflicts = await findConflicts(instituteId, candidate, excludeId);
  if (conflicts.length > 0) {
    throw AppError.conflict(conflicts[0].message, {
      code: conflicts[0].type,
      details: { conflicts },
    });
  }
};

// ─── Admin CRUD ───────────────────────────────────────────────────────────────
const createTimetable = async (access, rawBody) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_CREATE);
  const input = parse(createTimetableSchema, rawBody);
  const batch = await validateReferences(access, input);

  await assertNoConflicts(access.instituteId, { ...input, branchId: batch.branchId });

  const startMinutes = toMinutes(input.startTime);
  const endMinutes = toMinutes(input.endTime);

  const created = await Timetable.create({
    instituteId: access.instituteId,
    branchId: batch.branchId,
    ...input,
    startMinutes,
    endMinutes,
    createdBy: access.userId,
    updatedBy: access.userId,
  });

  const [dto] = await hydrateTimetableDTOs(access.instituteId, [created.toObject()]);
  return dto;
};

const listTimetables = async (access, rawQuery = {}) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ);
  const query = parse(listTimetablesQuerySchema, rawQuery);

  // Intersect branchScopeFilter via $and so a client ?branchId= can never overwrite branch scope.
  const and = [branchScopeFilter(access)];
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.branchId) and.push({ branchId: query.branchId });
  if (query.dayOfWeek) and.push({ dayOfWeek: query.dayOfWeek });
  if (query.status) and.push({ status: query.status });
  if (query.room) and.push({ room: new RegExp(query.room.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') });
  const filter = and.length === 1 ? and[0] : { $and: and };

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await Promise.all([
    Timetable.find(filter).byTenant(access.instituteId).sort({ dayOfWeek: 1, startMinutes: 1 }).skip(skip).limit(query.limit).lean(),
    Timetable.countDocuments(filter).byTenant(access.instituteId),
  ]);

  const timetables = await hydrateTimetableDTOs(access.instituteId, rows);
  return {
    timetables,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const getTimetable = async (access, id) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ);
  parse(objectIdSchema, id);
  const row = await Timetable.findOne({ $and: [{ _id: id }, branchScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!row) throw AppError.notFound('Timetable entry not found.');
  const [dto] = await hydrateTimetableDTOs(access.instituteId, [row]);
  return dto;
};

const updateTimetable = async (access, id, rawBody) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_UPDATE);
  parse(objectIdSchema, id);
  const input = parse(updateTimetableSchema, rawBody);

  const existing = await Timetable.findOne({ $and: [{ _id: id }, branchScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!existing) throw AppError.notFound('Timetable entry not found.');

  const merged = {
    academicSessionId: input.academicSessionId !== undefined ? input.academicSessionId : existing.academicSessionId,
    batchId: input.batchId !== undefined ? input.batchId : existing.batchId,
    subjectId: input.subjectId !== undefined ? input.subjectId : existing.subjectId,
    teacherId: input.teacherId !== undefined ? input.teacherId : existing.teacherId,
    entryType: input.entryType !== undefined ? input.entryType : existing.entryType,
    title: input.title !== undefined ? input.title : existing.title,
    room: input.room !== undefined ? input.room : existing.room,
    dayOfWeek: input.dayOfWeek !== undefined ? input.dayOfWeek : existing.dayOfWeek,
    startTime: input.startTime !== undefined ? input.startTime : existing.startTime,
    endTime: input.endTime !== undefined ? input.endTime : existing.endTime,
    description: input.description !== undefined ? input.description : existing.description,
    status: input.status !== undefined ? input.status : existing.status,
  };

  const batch = await validateReferences(access, merged);
  await assertNoConflicts(access.instituteId, { ...merged, branchId: batch.branchId }, existing._id);

  const updated = await Timetable.findOneAndUpdate(
    { _id: existing._id },
    {
      $set: {
        ...merged,
        branchId: batch.branchId,
        startMinutes: toMinutes(merged.startTime),
        endMinutes: toMinutes(merged.endTime),
        updatedBy: access.userId,
      },
    },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();

  const [dto] = await hydrateTimetableDTOs(access.instituteId, [updated]);
  return dto;
};

const deleteTimetable = async (access, id) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_DELETE);
  parse(objectIdSchema, id);
  const deleted = await Timetable.findOneAndDelete({ $and: [{ _id: id }, branchScopeFilter(access)] })
    .byTenant(access.instituteId)
    .lean();
  if (!deleted) throw AppError.notFound('Timetable entry not found.');
  return { id: String(deleted._id) };
};

const checkConflicts = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ);
  const q = parse(conflictCheckQuerySchema, rawQuery);
  const batch = await loadScopedBatch(access, q.batchId);
  if (q.teacherId) {
    const tutorOk = await Tutor.exists({ _id: q.teacherId, archivedAt: null }).byTenant(access.instituteId);
    if (!tutorOk) throw AppError.notFound('Teacher not found.');
  }
  const conflicts = await findConflicts(
    access.instituteId,
    { ...q, branchId: batch.branchId, status: TIMETABLE_STATUS.ACTIVE },
    q.excludeId || null
  );
  return { hasConflicts: conflicts.length > 0, conflicts };
};

// ─── Role-Scoped Read Views ───────────────────────────────────────────────────
const getBatchTimetable = async (access, batchId) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ);
  parse(objectIdSchema, batchId);
  await loadScopedBatch(access, batchId);
  const rows = await Timetable.find({ batchId, status: TIMETABLE_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .lean();
  return { timetables: await hydrateTimetableDTOs(access.instituteId, rows) };
};

const getTeacherTimetable = async (access, teacherId) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ);
  parse(objectIdSchema, teacherId);
  const tutor = await Tutor.findOne({ _id: teacherId, archivedAt: null }).byTenant(access.instituteId).lean();
  if (!tutor) throw AppError.notFound('Teacher not found.');

  const rows = await Timetable.find({
    $and: [{ teacherId, status: TIMETABLE_STATUS.ACTIVE }, branchScopeFilter(access)],
  })
    .byTenant(access.instituteId)
    .lean();
  return { timetables: await hydrateTimetableDTOs(access.instituteId, rows) };
};

const getMyTeacherTimetable = async (access) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ_OWN);
  const tutor = await Tutor.findOne({ linkedUserId: access.userId, archivedAt: null, status: 'active' })
    .byTenant(access.instituteId)
    .lean();
  if (!tutor) return { linked: false, timetables: [] };

  const rows = await Timetable.find({ teacherId: tutor._id, status: TIMETABLE_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .lean();
  return { linked: true, timetables: await hydrateTimetableDTOs(access.instituteId, rows) };
};

const getMyStudentTimetable = async (access) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ_OWN);
  const user = await User.findOne({ _id: access.userId, instituteId: access.instituteId, status: 'active' })
    .select('linkedStudentId')
    .lean();
  if (!user || !user.linkedStudentId) return { linked: false, timetables: [] };

  const student = await Student.findOne({ _id: user.linkedStudentId, archivedAt: null })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();
  if (!student) return { linked: false, timetables: [] };

  const batches = await Batch.find({ 'students.studentId': student._id, archivedAt: null, status: 'active' })
    .byTenant(access.instituteId)
    .select('_id')
    .lean();
  const batchIds = batches.map((b) => b._id);
  if (!batchIds.length) return { linked: true, timetables: [] };

  const rows = await Timetable.find({ batchId: { $in: batchIds }, status: TIMETABLE_STATUS.ACTIVE })
    .byTenant(access.instituteId)
    .lean();
  return { linked: true, timetables: await hydrateTimetableDTOs(access.instituteId, rows) };
};

const getMyParentChildrenTimetables = async (access) => {
  assertAllowed(access, PERMISSIONS.TIMETABLE_READ_OWN);
  const parent = await resolveLinkedParentForUser(access);

  const links = await StudentGuardian.find({ parentId: parent._id, status: 'active' })
    .byTenant(access.instituteId)
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();
  if (!links.length) return { children: [] };

  const studentIds = links.map((l) => l.studentId);
  const students = await Student.find({ _id: { $in: studentIds }, archivedAt: null })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber')
    .lean();
  const studentMap = new Map(students.map((s) => [String(s._id), s]));

  const batches = await Batch.find({ 'students.studentId': { $in: students.map((s) => s._id) }, archivedAt: null, status: 'active' })
    .byTenant(access.instituteId)
    .select('_id students.studentId')
    .lean();

  const allBatchIds = batches.map((b) => b._id);
  const rows = allBatchIds.length
    ? await Timetable.find({ batchId: { $in: allBatchIds }, status: TIMETABLE_STATUS.ACTIVE }).byTenant(access.instituteId).lean()
    : [];
  const hydrated = await hydrateTimetableDTOs(access.instituteId, rows);
  const byBatch = new Map();
  for (const item of hydrated) {
    const list = byBatch.get(item.batchId) || [];
    list.push(item);
    byBatch.set(item.batchId, list);
  }

  const children = [];
  for (const link of links) {
    const s = studentMap.get(String(link.studentId));
    if (!s) continue;
    const childBatchIds = batches
      .filter((b) => (b.students || []).some((st) => String(st.studentId) === String(s._id)))
      .map((b) => String(b._id));
    const childEntries = sortEntries(childBatchIds.flatMap((bid) => byBatch.get(bid) || []));
    children.push({
      studentId: String(s._id),
      fullName: fullNameOf(s),
      admissionNumber: s.admissionNumber,
      timetables: childEntries,
    });
  }

  return { children };
};

module.exports = {
  createTimetable,
  listTimetables,
  getTimetable,
  updateTimetable,
  deleteTimetable,
  checkConflicts,
  getBatchTimetable,
  getTeacherTimetable,
  getMyTeacherTimetable,
  getMyStudentTimetable,
  getMyParentChildrenTimetables,
};
