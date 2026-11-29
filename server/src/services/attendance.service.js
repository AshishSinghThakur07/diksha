// server/src/services/attendance.service.js
// Attendance Management business logic (Module 17):
// session lifecycle, bulk & single marking, concurrency checks, role-scoped dashboards, analytics, and reports.

const mongoose = require('mongoose');
const AttendanceSession = require('../models/AttendanceSession');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Timetable = require('../models/Timetable');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { batchScopeFilter } = require('../authorization/accessContext');
const { resolveLinkedParentForUser } = require('./parent.policy');
const { TIMETABLE_STATUS } = require('../models/Timetable');
const {
  ATTENDANCE_RECORD_STATUS,
  SESSION_STATUS,
  DEFAULT_LOW_ATTENDANCE_THRESHOLD,
  parseDateInfo,
  monthBounds,
  isMarkedStatus,
  isAttendedStatus,
  calculatePercentage,
  summarizeRecords,
  aggregateStudentAttendance,
} = require('../attendance/calculations');
const {
  parse,
  objectIdSchema,
  createSessionSchema,
  updateSessionSchema,
  bulkMarkRecordsSchema,
  updateSingleRecordSchema,
  listSessionsQuerySchema,
  dateRangeFilterQuerySchema,
  analyticsQuerySchema,
  reportsQuerySchema,
  teacherMeQuerySchema,
} = require('../validators/attendance.validator');
const {
  fullNameOf,
  assertAllowed,
  loadTutorScopeForUser,
  loadAuthorizedBatch,
  loadAuthorizedSession,
  validateSessionReferences,
  recordAttendanceEvent,
  hydrateSessionDTOs,
} = require('./attendance.scope');
const { invalidateBatchAnalyticsCache } = require('./analytics/batchDashboardAnalytics.service');

const recordAttendanceEventAndInvalidate = async (access, session, event) => {
  await recordAttendanceEvent(access, session, event);
  if (access?.instituteId && session?.batchId) {
    await invalidateBatchAnalyticsCache({ instituteId: access.instituteId, batchId: session.batchId });
  }
};

const assertExpectedUpdatedAt = (existing, expectedUpdatedAt) => {
  if (!expectedUpdatedAt) return;
  const expectedMs = new Date(expectedUpdatedAt).getTime();
  const actualMs = existing.updatedAt ? new Date(existing.updatedAt).getTime() : 0;
  if (Math.abs(actualMs - expectedMs) > 0) {
    throw AppError.conflict('Attendance session was updated by another user. Refresh and try again.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }
};

const validatePayloadStudentsAgainstBatch = (batch, recordsInput = []) => {
  const enrolledSet = new Set((batch.students || []).map((s) => String(s.studentId)));
  const seen = new Set();
  const invalidStudentIds = [];

  for (const r of recordsInput) {
    const sid = String(r.studentId);
    if (seen.has(sid)) {
      throw AppError.badRequest('Duplicate student ID provided in attendance records payload.', {
        code: 'DUPLICATE_STUDENT_IN_PAYLOAD',
      });
    }
    seen.add(sid);
    if (!enrolledSet.has(sid)) {
      invalidStudentIds.push(sid);
    }
  }

  if (invalidStudentIds.length) {
    throw AppError.badRequest('One or more students do not belong to the selected batch.', {
      code: 'STUDENT_NOT_IN_BATCH',
      invalidStudentIds,
    });
  }
};

const buildDateRangeFilter = ({ date, month, startDate, endDate }) => {
  if (date) {
    const info = parseDateInfo(date);
    return { dateKey: info.dateKey };
  }
  if (month) {
    const bounds = monthBounds(month);
    return { attendanceDate: { $gte: bounds.startDate, $lte: bounds.endDate } };
  }
  const range = {};
  if (startDate) range.$gte = parseDateInfo(startDate).attendanceDate;
  if (endDate) range.$lte = parseDateInfo(endDate).attendanceDate;
  if (range.$gte && range.$lte && range.$lte < range.$gte) {
    throw AppError.badRequest('End date cannot be earlier than start date.', { code: 'INVALID_DATE_RANGE' });
  }
  return Object.keys(range).length ? { attendanceDate: range } : null;
};

const buildScopedSessionFilter = async (access, query = {}) => {
  const and = [{ archivedAt: null }, batchScopeFilter(access)];
  if (query.branchId) and.push({ branchId: query.branchId });
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  if (query.timetableEntryId) and.push({ timetableEntryId: query.timetableEntryId });
  if (query.sessionStatus) and.push({ sessionStatus: query.sessionStatus });
  if (query.studentId && query.status) {
    and.push({ records: { $elemMatch: { studentId: query.studentId, status: query.status } } });
  } else if (query.studentId) {
    and.push({ 'records.studentId': query.studentId });
  } else if (query.status) {
    and.push({ 'records.status': query.status });
  }

  const dateCondition = buildDateRangeFilter(query);
  if (dateCondition) and.push(dateCondition);

  const tutorScope = await loadTutorScopeForUser(access);
  if (tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
      and.push({ _id: null });
    } else {
      and.push({ batchId: { $in: tutorScope.assignedBatchIds } });
    }
  }

  return {
    filter: and.length === 1 ? and[0] : { $and: and },
    tutorScope,
  };
};

const toObjectId = (v) => (v instanceof mongoose.Types.ObjectId ? v : new mongoose.Types.ObjectId(String(v)));

const toAggregateMatchFilter = (access, query = {}, tutorScope = null) => {
  const and = [{ archivedAt: null }];
  if (!access.isInstituteWide) {
    const branchIds = [...access.branchGrants.keys()].map(toObjectId);
    and.push({ branchId: { $in: branchIds.length ? branchIds : [] } });
  }
  if (query.branchId) and.push({ branchId: toObjectId(query.branchId) });
  if (query.batchId) and.push({ batchId: toObjectId(query.batchId) });
  if (query.teacherId) and.push({ teacherId: toObjectId(query.teacherId) });
  if (query.subjectId) and.push({ subjectId: toObjectId(query.subjectId) });
  if (query.academicSessionId) and.push({ academicSessionId: toObjectId(query.academicSessionId) });
  if (query.timetableEntryId) and.push({ timetableEntryId: toObjectId(query.timetableEntryId) });
  if (query.sessionStatus) and.push({ sessionStatus: query.sessionStatus });
  if (query.studentId && query.status) {
    and.push({ records: { $elemMatch: { studentId: toObjectId(query.studentId), status: query.status } } });
  } else if (query.studentId) {
    and.push({ 'records.studentId': toObjectId(query.studentId) });
  } else if (query.status) {
    and.push({ 'records.status': query.status });
  }
  const dateCond = buildDateRangeFilter(query);
  if (dateCond) and.push(dateCond);

  if (tutorScope && tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
      and.push({ _id: null });
    } else {
      and.push({ batchId: { $in: tutorScope.assignedBatchIds.map(toObjectId) } });
    }
  }
  return and.length === 1 ? and[0] : { $and: and };
};

const createSession = async (access, rawBody) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_CREATE);
  const input = parse(createSessionSchema, rawBody);

  const dateInfo = parseDateInfo(input.attendanceDate);
  if (!dateInfo) throw AppError.badRequest('Invalid attendance date.', { code: 'VALIDATION_ERROR' });

  const { batch, tutorScope } = await loadAuthorizedBatch(access, input.batchId, {
    permission: PERMISSIONS.ATTENDANCE_CREATE,
  });
  validatePayloadStudentsAgainstBatch(batch, input.records);

  const refs = await validateSessionReferences(access, batch, input);
  if (!refs.teacherId && tutorScope.isTutor && tutorScope.tutor) {
    refs.teacherId = tutorScope.tutor._id;
  }

  const dupQuery = {
    batchId: batch._id,
    dateKey: dateInfo.dateKey,
    timetableEntryId: refs.timetableEntryId || null,
    archivedAt: null,
  };
  const existingDup = await AttendanceSession.exists(dupQuery).byTenant(access.instituteId);
  if (existingDup) {
    throw AppError.conflict('An attendance session already exists for this batch, date, and timetable slot.', {
      code: 'DUPLICATE_ATTENDANCE_SESSION',
    });
  }

  const now = new Date();
  const payloadByStudent = new Map(input.records.map((r) => [String(r.studentId), r]));
  const activeRosterStudents = batch.students.length
    ? await Student.find({ _id: { $in: batch.students.map((s) => s.studentId) }, archivedAt: null })
        .byTenant(access.instituteId)
        .select('_id')
        .lean()
    : [];

  const mergedStudentIds = new Set(activeRosterStudents.map((s) => String(s._id)));
  for (const r of input.records) mergedStudentIds.add(String(r.studentId));

  const records = [...mergedStudentIds].map((sid) => {
    const provided = payloadByStudent.get(sid);
    if (provided) {
      const marked = isMarkedStatus(provided.status);
      return {
        studentId: sid,
        status: provided.status,
        remarks: provided.remarks || '',
        markedBy: marked ? access.userId : null,
        markedAt: marked ? now : null,
        updatedBy: marked ? access.userId : null,
        updatedAt: marked ? now : null,
      };
    }
    return {
      studentId: sid,
      status: ATTENDANCE_RECORD_STATUS.UNMARKED,
      remarks: '',
      markedBy: null,
      markedAt: null,
      updatedBy: null,
      updatedAt: null,
    };
  });

  const markedIds = input.records.filter((r) => isMarkedStatus(r.status)).map((r) => r.studentId);
  const anyMarked = markedIds.length > 0;
  const sessionStatus =
    input.sessionStatus === SESSION_STATUS.FINALIZED
      ? SESSION_STATUS.FINALIZED
      : anyMarked
        ? SESSION_STATUS.MARKED
        : SESSION_STATUS.DRAFT;

  let doc;
  try {
    doc = await AttendanceSession.create({
      instituteId: access.instituteId,
      branchId: batch.branchId,
      batchId: batch._id,
      academicSessionId: refs.academicSessionId,
      timetableEntryId: refs.timetableEntryId,
      subjectId: refs.subjectId,
      teacherId: refs.teacherId,
      attendanceDate: dateInfo.attendanceDate,
      dateKey: dateInfo.dateKey,
      sessionStatus,
      lateCountsAsPresent: input.lateCountsAsPresent !== undefined ? input.lateCountsAsPresent : true,
      notes: input.notes || '',
      records,
      markedBy: anyMarked ? access.userId : null,
      markedAt: anyMarked ? now : null,
      finalizedBy: sessionStatus === SESSION_STATUS.FINALIZED ? access.userId : null,
      finalizedAt: sessionStatus === SESSION_STATUS.FINALIZED ? now : null,
      createdBy: access.userId,
      updatedBy: access.userId,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      throw AppError.conflict('An attendance session already exists for this batch, date, and timetable slot.', {
        code: 'DUPLICATE_ATTENDANCE_SESSION',
      });
    }
    throw err;
  }

  await recordAttendanceEventAndInvalidate(access, doc, {
    type: 'SESSION_CREATED',
    changedStudentIds: markedIds,
    changedCount: markedIds.length,
    toStatus: doc.sessionStatus,
  });

  const [dto] = await hydrateSessionDTOs(access.instituteId, [doc.toObject()]);
  return dto;
};

const listSessions = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ);
  const query = parse(listSessionsQuerySchema, rawQuery);
  const { filter } = await buildScopedSessionFilter(access, query);

  const skip = (query.page - 1) * query.limit;
  const [rows, total] = await Promise.all([
    AttendanceSession.find(filter)
      .byTenant(access.instituteId)
      .sort({ attendanceDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    AttendanceSession.countDocuments(filter).byTenant(access.instituteId),
  ]);

  const sessions = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: false });
  return {
    sessions,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

const getSession = async (access, sessionId) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ);
  parse(objectIdSchema, sessionId);
  const { session, events } = await loadAuthorizedSession(access, sessionId, { includeEvents: true });
  const actorIds = [...new Set(events.map((ev) => ev.actorId).filter(Boolean).map(String))];
  const [dtoList, actors] = await Promise.all([
    hydrateSessionDTOs(access.instituteId, [session], { includeRecords: true }),
    actorIds.length
      ? User.find({ _id: { $in: actorIds }, instituteId: access.instituteId }).select('fullName role').lean()
      : [],
  ]);
  const actorMap = new Map(actors.map((a) => [String(a._id), { id: String(a._id), fullName: a.fullName, role: a.role }]));
  return {
    session: dtoList[0],
    auditEvents: events.map((ev) => ({
      id: String(ev._id),
      type: ev.type,
      actorId: ev.actorId ? String(ev.actorId) : null,
      actor: ev.actorId ? actorMap.get(String(ev.actorId)) || null : null,
      actorRole: ev.actorRole,
      changedCount: ev.changedCount,
      fromStatus: ev.fromStatus,
      toStatus: ev.toStatus,
      reason: ev.reason || '',
      createdAt: ev.createdAt,
    })),
  };
};

const updateSession = async (access, sessionId, rawBody) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_UPDATE);
  parse(objectIdSchema, sessionId);
  const input = parse(updateSessionSchema, rawBody);

  const { session } = await loadAuthorizedSession(access, sessionId, {
    permission: PERMISSIONS.ATTENDANCE_UPDATE,
  });
  assertExpectedUpdatedAt(session, input.expectedUpdatedAt);

  const batch = await Batch.findOne({ _id: session.batchId }).byTenant(access.instituteId).lean();
  const refs = await validateSessionReferences(access, batch, {
    academicSessionId: input.academicSessionId !== undefined ? input.academicSessionId : session.academicSessionId,
    subjectId: input.subjectId !== undefined ? input.subjectId : session.subjectId,
    teacherId: input.teacherId !== undefined ? input.teacherId : session.teacherId,
    timetableEntryId: session.timetableEntryId,
  });

  const now = new Date();
  const nextStatus = input.sessionStatus !== undefined ? input.sessionStatus : session.sessionStatus;
  const $set = {
    academicSessionId: refs.academicSessionId,
    subjectId: refs.subjectId,
    teacherId: refs.teacherId,
    lateCountsAsPresent:
      input.lateCountsAsPresent !== undefined ? input.lateCountsAsPresent : session.lateCountsAsPresent,
    notes: input.notes !== undefined ? input.notes : session.notes,
    sessionStatus: nextStatus,
    updatedBy: access.userId,
  };
  if (nextStatus === SESSION_STATUS.FINALIZED && session.sessionStatus !== SESSION_STATUS.FINALIZED) {
    $set.finalizedBy = access.userId;
    $set.finalizedAt = now;
  }

  const query = { _id: session._id, archivedAt: null };
  if (input.expectedUpdatedAt) query.updatedAt = new Date(input.expectedUpdatedAt);

  const updated = await AttendanceSession.findOneAndUpdate(
    query,
    { $set },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();

  if (!updated) {
    throw AppError.conflict('Attendance session was updated concurrently. Please refresh and retry.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  await recordAttendanceEventAndInvalidate(access, updated, {
    type: nextStatus === SESSION_STATUS.FINALIZED ? 'SESSION_FINALIZED' : 'SESSION_UPDATED',
    fromStatus: session.sessionStatus,
    toStatus: updated.sessionStatus,
    reason: input.reason || '',
  });

  const [dto] = await hydrateSessionDTOs(access.instituteId, [updated]);
  return dto;
};

const deleteSession = async (access, sessionId) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_DELETE);
  parse(objectIdSchema, sessionId);
  const { session } = await loadAuthorizedSession(access, sessionId, {
    permission: PERMISSIONS.ATTENDANCE_DELETE,
  });

  const now = new Date();
  const updated = await AttendanceSession.findOneAndUpdate(
    { _id: session._id, archivedAt: null },
    { $set: { archivedAt: now, deletedBy: access.userId, updatedBy: access.userId } },
    { new: true }
  )
    .byTenant(access.instituteId)
    .lean();

  if (!updated) throw AppError.notFound('Attendance session not found.');

  await recordAttendanceEventAndInvalidate(access, updated, {
    type: 'SESSION_DELETED',
    fromStatus: session.sessionStatus,
  });

  return { id: String(updated._id) };
};

const bulkMarkRecords = async (access, sessionId, rawBody) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_UPDATE);
  parse(objectIdSchema, sessionId);
  const input = parse(bulkMarkRecordsSchema, rawBody);

  const { session } = await loadAuthorizedSession(access, sessionId, {
    permission: PERMISSIONS.ATTENDANCE_UPDATE,
  });
  assertExpectedUpdatedAt(session, input.expectedUpdatedAt);

  const batch = await Batch.findOne({ _id: session.batchId, archivedAt: null })
    .byTenant(access.instituteId)
    .lean();
  if (!batch) throw AppError.notFound('Batch not found.');

  validatePayloadStudentsAgainstBatch(batch, input.records);

  const now = new Date();
  const existingMap = new Map((session.records || []).map((r) => [String(r.studentId), { ...r }]));
  const changedIds = [];

  for (const entry of input.records) {
    const sid = String(entry.studentId);
    const prev = existingMap.get(sid);
    const marked = isMarkedStatus(entry.status);
    if (!prev || prev.status !== entry.status || (entry.remarks ?? '') !== (prev.remarks ?? '')) {
      changedIds.push(sid);
    }
    existingMap.set(sid, {
      ...(prev && prev._id ? { _id: prev._id } : {}),
      studentId: sid,
      status: entry.status,
      remarks: entry.remarks !== undefined ? entry.remarks : prev?.remarks || '',
      markedBy: prev?.markedBy || (marked ? access.userId : null),
      markedAt: prev?.markedAt || (marked ? now : null),
      updatedBy: access.userId,
      updatedAt: now,
    });
  }

  const nextRecords = [...existingMap.values()];
  const hasAnyMarked = nextRecords.some((r) => isMarkedStatus(r.status));
  const nextStatus =
    input.sessionStatus === SESSION_STATUS.FINALIZED
      ? SESSION_STATUS.FINALIZED
      : hasAnyMarked
        ? SESSION_STATUS.MARKED
        : SESSION_STATUS.DRAFT;

  const $set = {
    records: nextRecords,
    sessionStatus: nextStatus,
    updatedBy: access.userId,
  };
  if (hasAnyMarked && !session.markedAt) {
    $set.markedBy = access.userId;
    $set.markedAt = now;
  }
  if (nextStatus === SESSION_STATUS.FINALIZED) {
    $set.finalizedBy = access.userId;
    $set.finalizedAt = now;
  }

  const query = { _id: session._id, archivedAt: null };
  if (input.expectedUpdatedAt) query.updatedAt = new Date(input.expectedUpdatedAt);

  const updated = await AttendanceSession.findOneAndUpdate(
    query,
    { $set },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();

  if (!updated) {
    throw AppError.conflict('Attendance session was updated concurrently. Please refresh and retry.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  await recordAttendanceEventAndInvalidate(access, updated, {
    type: 'BULK_MARKED',
    changedStudentIds: changedIds,
    changedCount: changedIds.length,
    fromStatus: session.sessionStatus,
    toStatus: updated.sessionStatus,
    reason: input.reason || '',
  });

  const [dto] = await hydrateSessionDTOs(access.instituteId, [updated]);
  return dto;
};

const updateSingleRecord = async (access, sessionId, recordId, rawBody) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_UPDATE);
  parse(objectIdSchema, sessionId);
  parse(objectIdSchema, recordId);
  const input = parse(updateSingleRecordSchema, rawBody);

  const { session } = await loadAuthorizedSession(access, sessionId, {
    permission: PERMISSIONS.ATTENDANCE_UPDATE,
  });
  assertExpectedUpdatedAt(session, input.expectedUpdatedAt);

  const idx = (session.records || []).findIndex(
    (r) => String(r._id) === String(recordId) || String(r.studentId) === String(recordId)
  );
  if (idx === -1) throw AppError.notFound('Student attendance record not found in this session.');

  const current = session.records[idx];
  const prevStatus = current.status;
  const nextStatus = input.status !== undefined ? input.status : current.status;
  const now = new Date();

  const updatedRecords = session.records.map((r, i) =>
    i === idx
      ? {
          ...r,
          status: nextStatus,
          remarks: input.remarks !== undefined ? input.remarks : r.remarks,
          markedBy: r.markedBy || (isMarkedStatus(nextStatus) ? access.userId : null),
          markedAt: r.markedAt || (isMarkedStatus(nextStatus) ? now : null),
          updatedBy: access.userId,
          updatedAt: now,
        }
      : r
  );

  const hasAnyMarked = updatedRecords.some((r) => isMarkedStatus(r.status));
  const nextSessionStatus =
    session.sessionStatus === SESSION_STATUS.FINALIZED
      ? SESSION_STATUS.FINALIZED
      : hasAnyMarked
        ? SESSION_STATUS.MARKED
        : SESSION_STATUS.DRAFT;

  const updateQuery = { _id: session._id, archivedAt: null };
  if (input.expectedUpdatedAt) updateQuery.updatedAt = new Date(input.expectedUpdatedAt);

  const updated = await AttendanceSession.findOneAndUpdate(
    updateQuery,
    {
      $set: {
        records: updatedRecords,
        sessionStatus: nextSessionStatus,
        updatedBy: access.userId,
        ...(hasAnyMarked && !session.markedAt ? { markedBy: access.userId, markedAt: now } : {}),
      },
    },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();

  if (!updated) {
    throw AppError.conflict('Attendance session was updated concurrently. Please refresh and retry.', {
      code: 'CONCURRENT_MODIFICATION',
    });
  }

  await recordAttendanceEventAndInvalidate(access, updated, {
    type: 'RECORD_UPDATED',
    changedStudentIds: [current.studentId],
    changedCount: 1,
    fromStatus: prevStatus,
    toStatus: nextStatus,
    reason: input.reason || '',
  });

  const [dto] = await hydrateSessionDTOs(access.instituteId, [updated]);
  return dto;
};

const getBatchAttendance = async (access, batchId, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ);
  parse(objectIdSchema, batchId);
  const query = parse(dateRangeFilterQuerySchema, rawQuery);
  const { batch } = await loadAuthorizedBatch(access, batchId);

  const and = [{ batchId: batch._id, archivedAt: null }];
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  const dateCond = buildDateRangeFilter(query);
  if (dateCond) and.push(dateCond);
  const filter = and.length === 1 ? and[0] : { $and: and };

  const rows = await AttendanceSession.find(filter)
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1, createdAt: -1 })
    .lean();

  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });
  const skip = (query.page - 1) * query.limit;
  const paginatedSessions = hydrated.slice(skip, skip + query.limit).map(({ records: _r, ...rest }) => rest);

  // Compute roster-wide summary
  const rosterStudentIds = (batch.students || []).map((s) => s.studentId);
  const rosterDocs = rosterStudentIds.length
    ? await Student.find({ _id: { $in: rosterStudentIds }, archivedAt: null })
        .byTenant(access.instituteId)
        .select('firstName middleName lastName admissionNumber status')
        .lean()
    : [];

  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  let unmarkedCount = 0;
  let attendedCount = 0;

  for (const s of hydrated) {
    presentCount += s.summary.presentCount;
    absentCount += s.summary.absentCount;
    lateCount += s.summary.lateCount;
    leaveCount += s.summary.leaveCount;
    unmarkedCount += s.summary.unmarkedCount;
    attendedCount += s.summary.attendedCount;
  }
  const markedCount = presentCount + absentCount + lateCount + leaveCount;

  const rosterSummary = rosterDocs.map((st) => {
    const agg = aggregateStudentAttendance(hydrated, st._id);
    return {
      studentId: String(st._id),
      fullName: fullNameOf(st),
      admissionNumber: st.admissionNumber,
      status: st.status,
      ...agg.summary,
    };
  });

  return {
    batch: {
      id: String(batch._id),
      name: batch.name,
      batchCode: batch.batchCode,
      branchId: String(batch.branchId),
      studentCount: rosterDocs.length,
    },
    summary: {
      totalSessions: hydrated.length,
      presentCount,
      absentCount,
      lateCount,
      leaveCount,
      unmarkedCount,
      markedCount,
      attendedCount,
      attendancePercentage: calculatePercentage(attendedCount, markedCount),
    },
    rosterSummary,
    sessions: paginatedSessions,
    pagination: {
      page: query.page,
      limit: query.limit,
      total: hydrated.length,
      pages: Math.max(1, Math.ceil(hydrated.length / query.limit)),
    },
  };
};

const getStudentAttendanceByAdmin = async (access, studentId, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ);
  parse(objectIdSchema, studentId);
  const query = parse(dateRangeFilterQuerySchema, rawQuery);

  const student = await Student.findOne({
    $and: [{ _id: studentId, archivedAt: null }, batchScopeFilter(access)],
  })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber branchId status')
    .lean();
  if (!student) throw AppError.notFound('Student not found.');

  const and = [{ archivedAt: null, 'records.studentId': student._id }, batchScopeFilter(access)];
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  const dateCond = buildDateRangeFilter(query);
  if (dateCond) and.push(dateCond);

  const tutorScope = await loadTutorScopeForUser(access);
  if (tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
      throw AppError.forbidden('You do not have access to this student’s attendance.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
    const enrolledInAssigned = await Batch.exists({
      _id: { $in: tutorScope.assignedBatchIds },
      'students.studentId': student._id,
      archivedAt: null,
    }).byTenant(access.instituteId);
    if (!enrolledInAssigned) {
      throw AppError.forbidden('You are only permitted to view attendance for students in your assigned batches.', {
        code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
      });
    }
    and.push({ batchId: { $in: tutorScope.assignedBatchIds } });
  }

  const rows = await AttendanceSession.find({ $and: and })
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1 })
    .lean();

  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });
  const agg = aggregateStudentAttendance(hydrated, student._id);

  return {
    student: {
      id: String(student._id),
      fullName: fullNameOf(student),
      admissionNumber: student.admissionNumber,
      branchId: String(student.branchId),
      status: student.status,
    },
    ...agg,
  };
};

const getMyStudentAttendance = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ_OWN);
  const query = parse(dateRangeFilterQuerySchema, rawQuery);

  const user = await User.findOne({ _id: access.userId, instituteId: access.instituteId, status: 'active' })
    .select('linkedStudentId')
    .lean();
  if (!user || !user.linkedStudentId) {
    return {
      linked: false,
      student: null,
      summary: summarizeRecords([]),
      monthlyCalendar: [],
      batchBreakdown: [],
      history: [],
    };
  }

  const student = await Student.findOne({ _id: user.linkedStudentId, archivedAt: null })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber branchId status')
    .lean();
  if (!student) {
    return {
      linked: false,
      student: null,
      summary: summarizeRecords([]),
      monthlyCalendar: [],
      batchBreakdown: [],
      history: [],
    };
  }

  const and = [{ archivedAt: null, 'records.studentId': student._id }];
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  const dateCond = buildDateRangeFilter(query);
  if (dateCond) and.push(dateCond);

  const rows = await AttendanceSession.find(and.length === 1 ? and[0] : { $and: and })
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1 })
    .lean();

  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });
  const agg = aggregateStudentAttendance(hydrated, student._id);

  return {
    linked: true,
    student: {
      id: String(student._id),
      fullName: fullNameOf(student),
      admissionNumber: student.admissionNumber,
      branchId: String(student.branchId),
      status: student.status,
    },
    ...agg,
  };
};

const getMyParentChildrenAttendance = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ_OWN);
  const query = parse(dateRangeFilterQuerySchema, rawQuery);
  const parent = await resolveLinkedParentForUser(access);

  const links = await StudentGuardian.find({ parentId: parent._id, status: 'active' })
    .byTenant(access.instituteId)
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();

  if (!links.length) return { parentId: String(parent._id), children: [] };

  let targetLinks = links;
  if (query.studentId) {
    const matched = links.filter((l) => String(l.studentId) === String(query.studentId));
    if (!matched.length) throw AppError.notFound('Student not found.');
    targetLinks = matched;
  }

  const studentIds = targetLinks.map((l) => l.studentId);
  const students = await Student.find({ _id: { $in: studentIds }, archivedAt: null })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber branchId status')
    .lean();
  const studentMap = new Map(students.map((s) => [String(s._id), s]));

  const and = [{ archivedAt: null, 'records.studentId': { $in: studentIds } }];
  if (query.batchId) and.push({ batchId: query.batchId });
  if (query.teacherId) and.push({ teacherId: query.teacherId });
  if (query.subjectId) and.push({ subjectId: query.subjectId });
  if (query.academicSessionId) and.push({ academicSessionId: query.academicSessionId });
  const dateCond = buildDateRangeFilter(query);
  if (dateCond) and.push(dateCond);

  const rows = await AttendanceSession.find(and.length === 1 ? and[0] : { $and: and })
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1 })
    .lean();

  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });

  const children = [];
  for (const link of targetLinks) {
    const st = studentMap.get(String(link.studentId));
    if (!st) continue;
    const agg = aggregateStudentAttendance(hydrated, st._id);
    children.push({
      student: {
        id: String(st._id),
        fullName: fullNameOf(st),
        admissionNumber: st.admissionNumber,
        branchId: String(st.branchId),
        status: st.status,
      },
      relation: link.relation,
      isPrimary: !!link.isPrimary,
      ...agg,
    });
  }

  return {
    parentId: String(parent._id),
    children,
  };
};

const getMyTeacherAttendance = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ_OWN);
  const query = parse(teacherMeQuerySchema, rawQuery);
  const dateInfo = parseDateInfo(query.date || new Date());

  const tutorScope = await loadTutorScopeForUser(access);
  if (!tutorScope.linked || !tutorScope.tutor) {
    return {
      linked: false,
      tutor: null,
      dateKey: dateInfo.dateKey,
      dayOfWeek: dateInfo.dayOfWeek,
      assignedBatches: [],
      todayTasks: [],
      recentSessions: [],
    };
  }

  const assignedBatches = tutorScope.assignedBatchIds.length
    ? await Batch.find({ _id: { $in: tutorScope.assignedBatchIds }, archivedAt: null })
        .byTenant(access.instituteId)
        .select('name batchCode branchId students')
        .lean()
    : [];

  const batchMap = new Map(assignedBatches.map((b) => [String(b._id), b]));

  const [todayTimetables, todaySessions, recentRows] = tutorScope.assignedBatchIds.length
    ? await Promise.all([
        Timetable.find({
          dayOfWeek: dateInfo.dayOfWeek,
          status: TIMETABLE_STATUS.ACTIVE,
          $or: [
            { teacherId: tutorScope.tutor._id },
            { teacherId: null, batchId: { $in: tutorScope.assignedBatchIds } },
          ],
        })
          .byTenant(access.instituteId)
          .sort({ startMinutes: 1 })
          .lean(),
        AttendanceSession.find({
          batchId: { $in: tutorScope.assignedBatchIds },
          dateKey: dateInfo.dateKey,
          archivedAt: null,
        })
          .byTenant(access.instituteId)
          .lean(),
        AttendanceSession.find({
          batchId: { $in: tutorScope.assignedBatchIds },
          archivedAt: null,
        })
          .byTenant(access.instituteId)
          .sort({ attendanceDate: -1, createdAt: -1 })
          .limit(12)
          .lean(),
      ])
    : [[], [], []];

  const hydratedToday = await hydrateSessionDTOs(access.instituteId, todaySessions, { includeRecords: false });
  const recentSessions = await hydrateSessionDTOs(access.instituteId, recentRows, { includeRecords: false });

  const sessionBySlot = new Map();
  const dailySessionByBatch = new Map();
  for (const s of hydratedToday) {
    if (s.timetableEntryId) sessionBySlot.set(String(s.timetableEntryId), s);
    else dailySessionByBatch.set(String(s.batchId), s);
  }

  const todayTasks = todayTimetables.map((tt) => {
    const existing = sessionBySlot.get(String(tt._id)) || null;
    const b = batchMap.get(String(tt.batchId));
    return {
      timetableEntryId: String(tt._id),
      batchId: String(tt.batchId),
      batch: b ? { id: String(b._id), name: b.name, batchCode: b.batchCode, branchId: String(b.branchId) } : null,
      subjectId: tt.subjectId ? String(tt.subjectId) : null,
      academicSessionId: tt.academicSessionId ? String(tt.academicSessionId) : null,
      startTime: tt.startTime,
      endTime: tt.endTime,
      room: tt.room || '',
      title: tt.title || '',
      rosterCount: b ? (b.students || []).length : 0,
      status: existing ? existing.sessionStatus : 'pending',
      existingSession: existing,
    };
  });

  const batchesSummary = assignedBatches.map((b) => ({
    id: String(b._id),
    name: b.name,
    batchCode: b.batchCode,
    branchId: String(b.branchId),
    rosterCount: (b.students || []).length,
    dailySession: dailySessionByBatch.get(String(b._id)) || null,
  }));

  return {
    linked: true,
    tutor: {
      id: String(tutorScope.tutor._id),
      fullName: fullNameOf(tutorScope.tutor),
      specialization: tutorScope.tutor.specialization || '',
    },
    dateKey: dateInfo.dateKey,
    dayOfWeek: dateInfo.dayOfWeek,
    assignedBatches: batchesSummary,
    todayTasks,
    recentSessions,
  };
};

const getAnalytics = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS);
  const query = parse(analyticsQuerySchema, rawQuery);
  const tutorScope = await loadTutorScopeForUser(access);
  const matchFilter = toAggregateMatchFilter(access, query, tutorScope);

  const batchScopeAnd = [{ archivedAt: null }, batchScopeFilter(access)];
  if (query.branchId) batchScopeAnd.push({ branchId: query.branchId });
  if (query.batchId) batchScopeAnd.push({ _id: query.batchId });
  if (query.academicSessionId || query.teacherId || query.subjectId || query.timetableEntryId) {
    const ttQuery = { status: TIMETABLE_STATUS.ACTIVE };
    if (query.branchId) ttQuery.branchId = query.branchId;
    if (query.batchId) ttQuery.batchId = query.batchId;
    if (query.academicSessionId) ttQuery.academicSessionId = query.academicSessionId;
    if (query.teacherId) ttQuery.teacherId = query.teacherId;
    if (query.subjectId) ttQuery.subjectId = query.subjectId;
    if (query.timetableEntryId) ttQuery._id = query.timetableEntryId;
    const ttBatchIds = await Timetable.distinct('batchId', ttQuery).byTenant(access.instituteId);
    batchScopeAnd.push({ _id: { $in: ttBatchIds } });
  }
  if (tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
      batchScopeAnd.push({ _id: null });
    } else {
      batchScopeAnd.push({ _id: { $in: tutorScope.assignedBatchIds } });
    }
  }

  const pipeline = [
    { $match: matchFilter },
    {
      $addFields: {
        sessionPresent: {
          $size: {
            $filter: { input: '$records', as: 'r', cond: { $eq: ['$$r.status', ATTENDANCE_RECORD_STATUS.PRESENT] } },
          },
        },
        sessionAbsent: {
          $size: {
            $filter: { input: '$records', as: 'r', cond: { $eq: ['$$r.status', ATTENDANCE_RECORD_STATUS.ABSENT] } },
          },
        },
        sessionLate: {
          $size: {
            $filter: { input: '$records', as: 'r', cond: { $eq: ['$$r.status', ATTENDANCE_RECORD_STATUS.LATE] } },
          },
        },
        sessionLeave: {
          $size: {
            $filter: { input: '$records', as: 'r', cond: { $eq: ['$$r.status', ATTENDANCE_RECORD_STATUS.LEAVE] } },
          },
        },
        sessionUnmarked: {
          $size: {
            $filter: { input: '$records', as: 'r', cond: { $eq: ['$$r.status', ATTENDANCE_RECORD_STATUS.UNMARKED] } },
          },
        },
      },
    },
    {
      $addFields: {
        sessionMarked: { $add: ['$sessionPresent', '$sessionAbsent', '$sessionLate', '$sessionLeave'] },
        sessionAttended: {
          $add: [
            '$sessionPresent',
            { $cond: [{ $ne: ['$lateCountsAsPresent', false] }, '$sessionLate', 0] },
          ],
        },
        monthKey: { $substrBytes: ['$dateKey', 0, 7] },
        weekKey: { $dateToString: { format: '%G-W%V', date: '$attendanceDate' } },
      },
    },
    {
      $facet: {
        overall: [
          {
            $group: {
              _id: null,
              totalSessions: { $sum: 1 },
              markedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.MARKED] }, 1, 0] } },
              finalizedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.FINALIZED] }, 1, 0] } },
              draftSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.DRAFT] }, 1, 0] } },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              unmarkedCount: { $sum: '$sessionUnmarked' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
        ],
        byBatch: [
          {
            $group: {
              _id: '$batchId',
              totalSessions: { $sum: 1 },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              unmarkedCount: { $sum: '$sessionUnmarked' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
        ],
        daily: [
          {
            $group: {
              _id: '$dateKey',
              sessionsCount: { $sum: 1 },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
          { $sort: { _id: 1 } },
        ],
        weekly: [
          {
            $group: {
              _id: '$weekKey',
              sessionsCount: { $sum: 1 },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
          { $sort: { _id: 1 } },
        ],
        monthly: [
          {
            $group: {
              _id: '$monthKey',
              sessionsCount: { $sum: 1 },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
          { $sort: { _id: 1 } },
        ],
        students: [
          { $unwind: '$records' },
          ...(query.studentId ? [{ $match: { 'records.studentId': toObjectId(query.studentId) } }] : []),
          ...(query.status ? [{ $match: { 'records.status': query.status } }] : []),
          {
            $group: {
              _id: '$records.studentId',
              presentCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.PRESENT] }, 1, 0] } },
              absentCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.ABSENT] }, 1, 0] } },
              lateCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LATE] }, 1, 0] } },
              leaveCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LEAVE] }, 1, 0] } },
              unmarkedCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.UNMARKED] }, 1, 0] } },
              attendedCount: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.PRESENT] },
                        {
                          $and: [
                            { $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LATE] },
                            { $ne: ['$lateCountsAsPresent', false] },
                          ],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ];

  const [aggResult, scopedBatches] = await Promise.all([
    AttendanceSession.aggregate(pipeline).option({ tenantId: access.instituteId }),
    Batch.find(batchScopeAnd.length === 1 ? batchScopeAnd[0] : { $and: batchScopeAnd })
      .byTenant(access.instituteId)
      .select('name batchCode students')
      .lean(),
  ]);

  const facet = aggResult[0] || {};
  const ov = (facet.overall && facet.overall[0]) || {
    totalSessions: 0,
    markedSessions: 0,
    finalizedSessions: 0,
    draftSessions: 0,
    presentCount: 0,
    absentCount: 0,
    lateCount: 0,
    leaveCount: 0,
    unmarkedCount: 0,
    markedCount: 0,
    attendedCount: 0,
  };

  const enrolledSet = new Set();
  const batchDocMap = new Map();
  for (const b of scopedBatches) {
    batchDocMap.set(String(b._id), b);
    for (const s of b.students || []) enrolledSet.add(String(s.studentId));
  }

  const missingBatchIds = (facet.byBatch || [])
    .map((b) => String(b._id))
    .filter((id) => !batchDocMap.has(id));
  if (missingBatchIds.length) {
    const extraBatches = await Batch.find({ _id: { $in: missingBatchIds } })
      .byTenant(access.instituteId)
      .select('name batchCode students')
      .lean();
    for (const b of extraBatches) {
      batchDocMap.set(String(b._id), b);
      for (const s of b.students || []) enrolledSet.add(String(s.studentId));
    }
  }

  const studentIds = (facet.students || []).map((s) => s._id);
  const studentDocs = studentIds.length
    ? await Student.find({ _id: { $in: studentIds } })
        .byTenant(access.instituteId)
        .select('firstName middleName lastName admissionNumber status')
        .lean()
    : [];
  const studentDocMap = new Map(
    studentDocs.map((st) => [
      String(st._id),
      { id: String(st._id), fullName: fullNameOf(st), admissionNumber: st.admissionNumber, status: st.status },
    ])
  );

  const threshold = query.lowAttendanceThreshold ?? DEFAULT_LOW_ATTENDANCE_THRESHOLD;

  const batchSummaries = (facet.byBatch || []).map((b) => {
    const id = String(b._id);
    const doc = batchDocMap.get(id);
    return {
      batchId: id,
      batch: doc ? { id, name: doc.name, batchCode: doc.batchCode } : null,
      enrolledStudents: doc ? (doc.students || []).length : 0,
      totalSessions: b.totalSessions,
      presentCount: b.presentCount,
      absentCount: b.absentCount,
      lateCount: b.lateCount,
      leaveCount: b.leaveCount,
      unmarkedCount: b.unmarkedCount,
      markedCount: b.markedCount,
      attendedCount: b.attendedCount,
      attendancePercentage: calculatePercentage(b.attendedCount, b.markedCount),
    };
  });

  const studentBreakdown = (facet.students || []).map((st) => {
    const id = String(st._id);
    const markedCount = st.presentCount + st.absentCount + st.lateCount + st.leaveCount;
    return {
      studentId: id,
      student: studentDocMap.get(id) || null,
      presentCount: st.presentCount,
      absentCount: st.absentCount,
      lateCount: st.lateCount,
      leaveCount: st.leaveCount,
      unmarkedCount: st.unmarkedCount,
      markedCount,
      attendedCount: st.attendedCount,
      attendancePercentage: calculatePercentage(st.attendedCount, markedCount),
    };
  });

  const lowAttendanceStudents = studentBreakdown
    .filter((st) => st.markedCount > 0 && st.attendancePercentage < threshold)
    .sort((a, b) => a.attendancePercentage - b.attendancePercentage);

  const absenceTrends = studentBreakdown
    .filter((st) => st.absentCount > 0 || st.leaveCount > 0)
    .sort((a, b) => b.absentCount - a.absentCount || a.attendancePercentage - b.attendancePercentage)
    .slice(0, 20);

  const dailyTrend = (facet.daily || []).map((d) => ({
    dateKey: d._id,
    sessionsCount: d.sessionsCount,
    presentCount: d.presentCount,
    absentCount: d.absentCount,
    lateCount: d.lateCount,
    leaveCount: d.leaveCount,
    markedCount: d.markedCount,
    attendedCount: d.attendedCount,
    attendancePercentage: calculatePercentage(d.attendedCount, d.markedCount),
  }));

  const weeklyTrend = (facet.weekly || []).map((w) => ({
    weekKey: w._id,
    sessionsCount: w.sessionsCount,
    presentCount: w.presentCount,
    absentCount: w.absentCount,
    lateCount: w.lateCount,
    leaveCount: w.leaveCount,
    markedCount: w.markedCount,
    attendedCount: w.attendedCount,
    attendancePercentage: calculatePercentage(w.attendedCount, w.markedCount),
  }));

  const monthlyTrend = (facet.monthly || []).map((m) => ({
    monthKey: m._id,
    sessionsCount: m.sessionsCount,
    presentCount: m.presentCount,
    absentCount: m.absentCount,
    lateCount: m.lateCount,
    leaveCount: m.leaveCount,
    markedCount: m.markedCount,
    attendedCount: m.attendedCount,
    attendancePercentage: calculatePercentage(m.attendedCount, m.markedCount),
  }));

  const totalMarkedStudents = studentBreakdown.filter((st) => st.markedCount > 0).length;

  return {
    threshold,
    totalEnrolledStudents: enrolledSet.size,
    totalMarkedStudents,
    summary: {
      totalSessions: ov.totalSessions,
      markedSessions: ov.markedSessions,
      finalizedSessions: ov.finalizedSessions,
      draftSessions: ov.draftSessions,
      totalEnrolledStudents: enrolledSet.size,
      totalMarkedStudents,
      presentCount: ov.presentCount,
      absentCount: ov.absentCount,
      lateCount: ov.lateCount,
      leaveCount: ov.leaveCount,
      unmarkedCount: ov.unmarkedCount,
      markedCount: ov.markedCount,
      attendedCount: ov.attendedCount,
      attendancePercentage: calculatePercentage(ov.attendedCount, ov.markedCount),
    },
    batchSummaries,
    studentBreakdown,
    lowAttendanceStudents,
    absenceTrends,
    dailyTrend,
    weeklyTrend,
    monthlyTrend,
  };
};

const getReports = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ);
  const query = parse(reportsQuerySchema, rawQuery);
  const { filter } = await buildScopedSessionFilter(access, query);

  const rows = await AttendanceSession.find(filter)
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1 })
    .lean();

  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });

  const entries = [];
  for (const s of hydrated) {
    for (const rec of s.records || []) {
      if (!query.status && !isMarkedStatus(rec.status)) continue;
      if (query.studentId && String(rec.studentId) !== String(query.studentId)) continue;
      if (query.status && rec.status !== query.status) continue;
      entries.push({
        sessionId: s.id,
        dateKey: s.dateKey,
        attendanceDate: s.attendanceDate,
        batchId: s.batchId,
        batch: s.batch,
        branch: s.branch,
        academicSession: s.academicSession,
        subject: s.subject,
        teacher: s.teacher,
        studentId: rec.studentId,
        student: rec.student,
        status: rec.status,
        remarks: rec.remarks || '',
        lateCountsAsPresent: s.lateCountsAsPresent,
        markedByUser: rec.markedByUser || s.markedByUser || null,
        markedAt: rec.markedAt || s.markedAt || null,
        updatedByUser: rec.updatedByUser || s.updatedByUser || null,
        updatedAt: rec.updatedAt || s.updatedAt || null,
      });
    }
  }

  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  let unmarkedCount = 0;
  let attendedCount = 0;
  let markedCount = 0;

  for (const e of entries) {
    if (e.status === ATTENDANCE_RECORD_STATUS.PRESENT) presentCount += 1;
    else if (e.status === ATTENDANCE_RECORD_STATUS.ABSENT) absentCount += 1;
    else if (e.status === ATTENDANCE_RECORD_STATUS.LATE) lateCount += 1;
    else if (e.status === ATTENDANCE_RECORD_STATUS.LEAVE) leaveCount += 1;
    else unmarkedCount += 1;
    if (isMarkedStatus(e.status)) markedCount += 1;
    if (isAttendedStatus(e.status, e.lateCountsAsPresent)) attendedCount += 1;
  }

  const total = entries.length;
  const skip = (query.page - 1) * query.limit;
  const paged = entries.slice(skip, skip + query.limit);

  return {
    summary: {
      markedCount,
      unmarkedCount,
      presentCount,
      absentCount,
      lateCount,
      leaveCount,
      attendedCount,
      attendancePercentage: calculatePercentage(attendedCount, markedCount),
    },
    records: paged,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
};

/**
 * Lightweight attendance overview map per studentId for Parent Portal Layer 2 integration.
 */
const getChildAttendanceSummariesMap = async (instituteId, studentIds = []) => {
  if (!studentIds.length) return new Map();
  const rows = await AttendanceSession.find({
    'records.studentId': { $in: studentIds },
    archivedAt: null,
  })
    .byTenant(instituteId)
    .select('dateKey attendanceDate batchId sessionStatus lateCountsAsPresent archivedAt records')
    .sort({ attendanceDate: -1 })
    .lean();

  const map = new Map();
  for (const sid of studentIds) {
    const agg = aggregateStudentAttendance(rows, sid);
    map.set(String(sid), agg.summary);
  }
  return map;
};

module.exports = {
  createSession,
  listSessions,
  getSession,
  updateSession,
  deleteSession,
  bulkMarkRecords,
  updateSingleRecord,
  getBatchAttendance,
  getStudentAttendanceByAdmin,
  getMyStudentAttendance,
  getMyParentChildrenAttendance,
  getMyTeacherAttendance,
  getAnalytics,
  getReports,
  getChildAttendanceSummariesMap,
};
