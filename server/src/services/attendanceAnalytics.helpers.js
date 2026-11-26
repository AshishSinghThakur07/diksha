// server/src/services/attendanceAnalytics.helpers.js
// Reusable MongoDB aggregation builders, reference validation, and entity hydration helpers for Module 18.

const mongoose = require('mongoose');
const AttendanceSession = require('../models/AttendanceSession');
const AcademicSession = require('../models/AcademicSession');
const Batch = require('../models/Batch');
const Branch = require('../models/Branch');
const Institute = require('../models/Institute');
const Student = require('../models/Student');
const Subject = require('../models/Subject');
const Timetable = require('../models/Timetable');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const AppError = require('../utils/AppError');
const { batchScopeFilter } = require('../authorization/accessContext');
const {
  ATTENDANCE_RECORD_STATUS,
  SESSION_STATUS,
  resolveAttendancePolicy,
  resolveAnalyticsDateWindow,
  calculatePercentage,
  calculateDelta,
  classifyAttendanceBand,
  parseDateInfo,
} = require('../attendance/calculations');
const { fullNameOf, loadTutorScopeForUser, loadAuthorizedBatch } = require('./attendance.scope');

const toObjectId = (v) =>
  v instanceof mongoose.Types.ObjectId ? v : new mongoose.Types.ObjectId(String(v));

const buildPeriodLabel = (query = {}, dateWindow = {}) => {
  if (query.date) return query.date;
  if (query.month) return query.month;
  if (dateWindow.startKey && dateWindow.endKey) return `${dateWindow.startKey} to ${dateWindow.endKey}`;
  if (dateWindow.endKey) return `Through ${dateWindow.endKey}`;
  return 'All conducted sessions';
};

const addDaysToDateKey = (dateKey, deltaDays) => {
  const info = parseDateInfo(dateKey);
  if (!info) return null;
  const shifted = new Date(info.attendanceDate.getTime() + deltaDays * 86400000);
  return parseDateInfo(shifted)?.dateKey || null;
};

/**
 * Validate caller-supplied scope filters against tenant & branch boundaries,
 * then resolve institute/branch timezone & attendance policies.
 */
const resolveAnalyticsScopeContext = async (access, query = {}) => {
  const [institute, branch, tutorScope] = await Promise.all([
    Institute.findById(access.instituteId).select('name settings').lean(),
    query.branchId
      ? Branch.findOne({
          $and: [
            { _id: query.branchId },
            ...(access.isInstituteWide ? [] : [{ _id: { $in: [...access.branchGrants.keys()] } }]),
          ],
        })
          .byTenant(access.instituteId)
          .select('name code status settings')
          .lean()
      : null,
    loadTutorScopeForUser(access),
  ]);

  if (!institute) throw AppError.notFound('Institute not found.');
  if (query.branchId && !branch) throw AppError.notFound('Branch not found.');

  let authorizedBatch = null;
  if (query.batchId) {
    const loaded = await loadAuthorizedBatch(access, query.batchId, { allowArchived: true });
    authorizedBatch = loaded.batch;
    if (query.branchId && String(authorizedBatch.branchId) !== String(query.branchId)) {
      throw AppError.badRequest('Selected batch does not belong to the selected branch.', {
        code: 'BATCH_BRANCH_MISMATCH',
      });
    }
  }

  let academicSession = null;
  if (query.academicSessionId) {
    academicSession = await AcademicSession.findOne({ _id: query.academicSessionId, archivedAt: null })
      .byTenant(access.instituteId)
      .select('name sessionCode startDate endDate status')
      .lean();
    if (!academicSession) throw AppError.notFound('Academic session not found.');
  }

  if (query.subjectId) {
    const ok = await Subject.exists({ _id: query.subjectId, archivedAt: null }).byTenant(access.instituteId);
    if (!ok) throw AppError.notFound('Subject not found.');
  }

  if (query.teacherId) {
    const ok = await Tutor.exists({ _id: query.teacherId, archivedAt: null }).byTenant(access.instituteId);
    if (!ok) throw AppError.notFound('Teacher not found.');
    if (!access.isInstituteWide) {
      const inBranch = await TutorBranchAssignment.exists({
        tutorId: query.teacherId,
        branchId: { $in: [...access.branchGrants.keys()] },
      }).byTenant(access.instituteId);
      if (!inBranch) throw AppError.notFound('Teacher not found.');
    }
  }

  if (query.studentId) {
    const studentDoc = await Student.findOne({
      $and: [{ _id: query.studentId, archivedAt: null }, batchScopeFilter(access)],
    })
      .byTenant(access.instituteId)
      .select('_id branchId')
      .lean();
    if (!studentDoc) throw AppError.notFound('Student not found.');
    if (tutorScope.isTutor) {
      if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
        throw AppError.forbidden('You do not have access to this student.', {
          code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
        });
      }
      const inAssigned = await Batch.exists({
        _id: { $in: tutorScope.assignedBatchIds },
        'students.studentId': studentDoc._id,
        archivedAt: null,
      }).byTenant(access.instituteId);
      if (!inAssigned) {
        throw AppError.forbidden('You are only permitted to view analytics for students in your assigned batches.', {
          code: 'TUTOR_NOT_ASSIGNED_TO_BATCH',
        });
      }
    }
  }

  const overrides = { ...query };
  if (query.threshold !== undefined && query.lowAttendanceThreshold === undefined) {
    overrides.lowAttendanceThreshold = query.threshold;
  }

  const policy = resolveAttendancePolicy({
    instituteSettings: institute.settings,
    branchSettings: branch?.settings,
    overrides,
  });

  const dateWindow = resolveAnalyticsDateWindow(query, policy);
  const periodLabel = buildPeriodLabel(query, dateWindow);

  return {
    institute,
    branch,
    tutorScope,
    authorizedBatch,
    academicSession,
    policy,
    dateWindow,
    periodLabel,
  };
};

const buildAnalyticsMatch = (access, query = {}, scopeCtx = {}) => {
  const { tutorScope, dateWindow } = scopeCtx;
  const and = [
    { archivedAt: null },
    { isHoliday: { $ne: true } },
    { sessionStatus: { $ne: SESSION_STATUS.CANCELLED } },
  ];

  if (!access.isInstituteWide) {
    const branchIds = [...access.branchGrants.keys()].map(toObjectId);
    and.push({ branchId: { $in: branchIds.length ? branchIds : [] } });
  }
  if (query.branchId) and.push({ branchId: toObjectId(query.branchId) });
  if (query.batchId) and.push({ batchId: toObjectId(query.batchId) });
  if (query.teacherId) and.push({ teacherId: toObjectId(query.teacherId) });
  if (query.subjectId) and.push({ subjectId: toObjectId(query.subjectId) });
  if (query.academicSessionId) and.push({ academicSessionId: toObjectId(query.academicSessionId) });

  if (query.studentId && query.status) {
    and.push({ records: { $elemMatch: { studentId: toObjectId(query.studentId), status: query.status } } });
  } else if (query.studentId) {
    and.push({ 'records.studentId': toObjectId(query.studentId) });
  } else if (query.status) {
    and.push({ 'records.status': query.status });
  }

  if (dateWindow?.startKey || dateWindow?.endKey) {
    const range = {};
    if (dateWindow.startKey) range.$gte = dateWindow.startKey;
    if (dateWindow.endKey) range.$lte = dateWindow.endKey;
    and.push({ dateKey: range });
  }

  if (tutorScope && tutorScope.isTutor) {
    if (!tutorScope.linked || !tutorScope.assignedBatchIds.length) {
      and.push({ _id: null });
    } else {
      and.push({ batchId: { $in: tutorScope.assignedBatchIds.map(toObjectId) } });
    }
  }

  return and.length === 1 ? and[0] : { $and: and };
};

/**
 * Execute centralized MongoDB $facet aggregation pipeline on `attendance_sessions`.
 */
const runAttendanceFacet = async (access, matchFilter, query = {}, policy = {}) => {
  const lateExpr =
    query.lateCountsAsPresent !== undefined
      ? policy.lateCountsAsPresent
        ? '$sessionLate'
        : 0
      : { $cond: [{ $ne: ['$lateCountsAsPresent', false] }, '$sessionLate', 0] };

  const leaveExpr = policy.leaveCountsAsPresent ? '$sessionLeave' : 0;

  const studentLateExpr =
    query.lateCountsAsPresent !== undefined
      ? policy.lateCountsAsPresent
        ? { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LATE] }, 1, 0] }
        : 0
      : {
          $cond: [
            {
              $and: [
                { $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LATE] },
                { $ne: ['$lateCountsAsPresent', false] },
              ],
            },
            1,
            0,
          ],
        };

  const studentLeaveExpr = policy.leaveCountsAsPresent
    ? { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LEAVE] }, 1, 0] }
    : 0;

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
        sessionAttended: { $add: ['$sessionPresent', lateExpr, leaveExpr] },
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
              draftSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.DRAFT] }, 1, 0] } },
              markedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.MARKED] }, 1, 0] } },
              finalizedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.FINALIZED] }, 1, 0] } },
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
              conductedSessions: { $sum: 1 },
              draftSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.DRAFT] }, 1, 0] } },
              markedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.MARKED] }, 1, 0] } },
              finalizedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.FINALIZED] }, 1, 0] } },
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
        byBatchDaily: [
          {
            $group: {
              _id: { batchId: '$batchId', dateKey: '$dateKey' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
          { $sort: { '_id.batchId': 1, '_id.dateKey': 1 } },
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
              unmarkedCount: { $sum: '$sessionUnmarked' },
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
              unmarkedCount: { $sum: '$sessionUnmarked' },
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
              unmarkedCount: { $sum: '$sessionUnmarked' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
          { $sort: { _id: 1 } },
        ],
        bySubject: [
          { $match: { subjectId: { $ne: null } } },
          {
            $group: {
              _id: '$subjectId',
              conductedSessions: { $sum: 1 },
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
        bySubjectBatch: [
          { $match: { subjectId: { $ne: null } } },
          {
            $group: {
              _id: { subjectId: '$subjectId', batchId: '$batchId' },
              conductedSessions: { $sum: 1 },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
        ],
        byTeacher: [
          { $match: { teacherId: { $ne: null } } },
          {
            $group: {
              _id: '$teacherId',
              conductedSessions: { $sum: 1 },
              draftSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.DRAFT] }, 1, 0] } },
              markedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.MARKED] }, 1, 0] } },
              finalizedSessions: { $sum: { $cond: [{ $eq: ['$sessionStatus', SESSION_STATUS.FINALIZED] }, 1, 0] } },
              presentCount: { $sum: '$sessionPresent' },
              absentCount: { $sum: '$sessionAbsent' },
              lateCount: { $sum: '$sessionLate' },
              leaveCount: { $sum: '$sessionLeave' },
              markedCount: { $sum: '$sessionMarked' },
              attendedCount: { $sum: '$sessionAttended' },
            },
          },
        ],
        students: [
          { $unwind: '$records' },
          ...(query.studentId ? [{ $match: { 'records.studentId': toObjectId(query.studentId) } }] : []),
          ...(query.status ? [{ $match: { 'records.status': query.status } }] : []),
          {
            $group: {
              _id: '$records.studentId',
              sessionsCount: { $sum: 1 },
              presentCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.PRESENT] }, 1, 0] } },
              absentCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.ABSENT] }, 1, 0] } },
              lateCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LATE] }, 1, 0] } },
              leaveCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.LEAVE] }, 1, 0] } },
              unmarkedCount: { $sum: { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.UNMARKED] }, 1, 0] } },
              attendedCount: {
                $sum: {
                  $add: [
                    { $cond: [{ $eq: ['$records.status', ATTENDANCE_RECORD_STATUS.PRESENT] }, 1, 0] },
                    studentLateExpr,
                    studentLeaveExpr,
                  ],
                },
              },
            },
          },
        ],
      },
    },
  ];

  const [res] = await AttendanceSession.aggregate(pipeline).option({ tenantId: access.instituteId });
  return res || {};
};

const loadScopedBatchesForAnalytics = async (access, query = {}, tutorScope = null) => {
  const and = [{ archivedAt: null }, batchScopeFilter(access)];
  if (query.branchId) and.push({ branchId: query.branchId });
  if (query.batchId) and.push({ _id: query.batchId });
  if (query.academicSessionId || query.teacherId || query.subjectId) {
    const ttFilter = { status: 'active' };
    if (query.branchId) ttFilter.branchId = query.branchId;
    if (query.batchId) ttFilter.batchId = query.batchId;
    if (query.academicSessionId) ttFilter.academicSessionId = query.academicSessionId;
    if (query.teacherId) ttFilter.teacherId = query.teacherId;
    if (query.subjectId) ttFilter.subjectId = query.subjectId;
    const ttBatchIds = await Timetable.distinct('batchId', ttFilter).byTenant(access.instituteId);
    and.push({ _id: { $in: ttBatchIds } });
  }
  if (tutorScope && tutorScope.isTutor) {
    and.push(
      tutorScope.linked && tutorScope.assignedBatchIds.length
        ? { _id: { $in: tutorScope.assignedBatchIds } }
        : { _id: null }
    );
  }
  return Batch.find(and.length === 1 ? and[0] : { $and: and })
    .byTenant(access.instituteId)
    .select('name batchCode branchId status students tutors')
    .lean();
};

const hydrateEntityMaps = async (instituteId, { batchIds = [], subjectIds = [], teacherIds = [], studentIds = [] } = {}) => {
  const [batches, subjects, tutors, students] = await Promise.all([
    batchIds.length
      ? Batch.find({ _id: { $in: batchIds } }).byTenant(instituteId).select('name batchCode branchId status students').lean()
      : [],
    subjectIds.length
      ? Subject.find({ _id: { $in: subjectIds } }).byTenant(instituteId).select('name subjectCode status').lean()
      : [],
    teacherIds.length
      ? Tutor.find({ _id: { $in: teacherIds } }).byTenant(instituteId).select('firstName middleName lastName employeeCode status').lean()
      : [],
    studentIds.length
      ? Student.find({ _id: { $in: studentIds } }).byTenant(instituteId).select('firstName middleName lastName admissionNumber branchId status').lean()
      : [],
  ]);

  return {
    batchMap: new Map(
      batches.map((b) => [
        String(b._id),
        {
          id: String(b._id),
          name: b.name,
          batchCode: b.batchCode,
          branchId: String(b.branchId),
          status: b.status,
          enrolledCount: (b.students || []).length,
        },
      ])
    ),
    subjectMap: new Map(
      subjects.map((s) => [
        String(s._id),
        { id: String(s._id), name: s.name, subjectCode: s.subjectCode, status: s.status },
      ])
    ),
    teacherMap: new Map(
      tutors.map((t) => [
        String(t._id),
        { id: String(t._id), fullName: fullNameOf(t), employeeCode: t.employeeCode || '', status: t.status },
      ])
    ),
    studentMap: new Map(
      students.map((st) => [
        String(st._id),
        {
          id: String(st._id),
          fullName: fullNameOf(st),
          admissionNumber: st.admissionNumber,
          branchId: String(st.branchId),
          status: st.status,
        },
      ])
    ),
  };
};

const formatTrendRows = (rows = [], keyField) =>
  rows.map((r) => ({
    [keyField]: r._id,
    sessionsCount: r.sessionsCount,
    presentCount: r.presentCount,
    absentCount: r.absentCount,
    lateCount: r.lateCount,
    leaveCount: r.leaveCount,
    unmarkedCount: r.unmarkedCount || 0,
    markedCount: r.markedCount,
    attendedCount: r.attendedCount,
    attendancePercentage: calculatePercentage(r.attendedCount, r.markedCount),
  }));

const computeBatchTrendDirections = (byBatchDaily = []) => {
  const byBatch = new Map();
  for (const row of byBatchDaily) {
    const id = String(row._id.batchId);
    const list = byBatch.get(id) || [];
    list.push({ dateKey: row._id.dateKey, markedCount: row.markedCount, attendedCount: row.attendedCount });
    byBatch.set(id, list);
  }
  const trends = new Map();
  for (const [id, list] of byBatch.entries()) {
    if (list.length < 2) {
      trends.set(id, { trendDelta: null, trendDirection: 'insufficient_data' });
      continue;
    }
    const splitIdx = Math.max(1, Math.floor(list.length / 2));
    const earlier = list.slice(0, splitIdx);
    const recent = list.slice(splitIdx);
    const sumArr = (arr) =>
      arr.reduce(
        (acc, x) => {
          acc.marked += x.markedCount;
          acc.attended += x.attendedCount;
          return acc;
        },
        { marked: 0, attended: 0 }
      );
    const eSum = sumArr(earlier);
    const rSum = sumArr(recent);
    const ePct = calculatePercentage(eSum.attended, eSum.marked);
    const rPct = calculatePercentage(rSum.attended, rSum.marked);
    const cmp = calculateDelta(rPct, ePct);
    trends.set(id, { trendDelta: cmp.delta, trendDirection: cmp.direction });
  }
  return trends;
};

const buildBatchComparisonList = ({ facet, batchMap, policy }) => {
  const trendMap = computeBatchTrendDirections(facet.byBatchDaily || []);
  const byId = new Map((facet.byBatch || []).map((b) => [String(b._id), b]));

  const mergedIds = new Set([...batchMap.keys(), ...byId.keys()]);
  const rows = [];
  for (const id of mergedIds) {
    const batchDoc = batchMap.get(id) || null;
    const agg = byId.get(id) || {
      conductedSessions: 0,
      draftSessions: 0,
      markedSessions: 0,
      finalizedSessions: 0,
      presentCount: 0,
      absentCount: 0,
      lateCount: 0,
      leaveCount: 0,
      unmarkedCount: 0,
      markedCount: 0,
      attendedCount: 0,
    };
    const avgPct = calculatePercentage(agg.attendedCount, agg.markedCount);
    const presentPct = calculatePercentage(agg.presentCount, agg.markedCount);
    const absencePct = calculatePercentage(agg.absentCount, agg.markedCount);
    const trend = trendMap.get(id) || { trendDelta: null, trendDirection: 'insufficient_data' };
    const band = classifyAttendanceBand(avgPct, {
      lowThreshold: policy.lowThreshold,
      nearThresholdMargin: policy.nearThresholdMargin,
    });

    rows.push({
      batchId: id,
      batch: batchDoc,
      studentCount: batchDoc ? batchDoc.enrolledCount : 0,
      conductedSessions: agg.conductedSessions,
      draftSessions: agg.draftSessions,
      markedSessions: agg.markedSessions,
      finalizedSessions: agg.finalizedSessions,
      presentCount: agg.presentCount,
      absentCount: agg.absentCount,
      lateCount: agg.lateCount,
      leaveCount: agg.leaveCount,
      unmarkedCount: agg.unmarkedCount,
      markedCount: agg.markedCount,
      attendedCount: agg.attendedCount,
      averageAttendancePercentage: avgPct,
      presentPercentage: presentPct,
      absencePercentage: absencePct,
      trendDelta: trend.trendDelta,
      trendDirection: trend.trendDirection,
      band: band.band,
    });
  }
  return rows;
};

const formatStudentBreakdownList = ({ rawStudents = [], studentMap, policy }) =>
  rawStudents.map((st) => {
    const id = String(st._id);
    const markedCount = st.presentCount + st.absentCount + st.lateCount + st.leaveCount;
    const pct = calculatePercentage(st.attendedCount, markedCount);
    const classification = classifyAttendanceBand(pct, {
      lowThreshold: policy.lowThreshold,
      nearThresholdMargin: policy.nearThresholdMargin,
      absentCount: st.absentCount,
      repeatedAbsencesMin: policy.repeatedAbsencesMin,
    });
    return {
      studentId: id,
      student: studentMap.get(id) || null,
      sessionsCount: st.sessionsCount,
      presentCount: st.presentCount,
      absentCount: st.absentCount,
      lateCount: st.lateCount,
      leaveCount: st.leaveCount,
      unmarkedCount: st.unmarkedCount,
      markedCount,
      attendedCount: st.attendedCount,
      attendancePercentage: pct,
      absenceFrequency: calculatePercentage(st.absentCount, markedCount),
      ...classification,
    };
  });

const formatOverviewSummary = ({ ov, activeStudentsCount, activeBatchesCount, studentBreakdown, policy }) => {
  const belowThresholdStudentsCount = studentBreakdown.filter((st) => st.isBelowThreshold).length;
  const nearThresholdStudentsCount = studentBreakdown.filter((st) => st.isNearThreshold).length;
  const repeatedAbsenceStudentsCount = studentBreakdown.filter((st) => st.isRepeatedAbsence).length;
  return {
    totalActiveStudents: activeStudentsCount,
    totalActiveBatches: activeBatchesCount,
    totalSessions: ov.totalSessions || 0,
    conductedSessions: ov.totalSessions || 0,
    draftSessions: ov.draftSessions || 0,
    markedSessions: ov.markedSessions || 0,
    finalizedSessions: ov.finalizedSessions || 0,
    presentCount: ov.presentCount || 0,
    absentCount: ov.absentCount || 0,
    lateCount: ov.lateCount || 0,
    leaveCount: ov.leaveCount || 0,
    unmarkedCount: ov.unmarkedCount || 0,
    markedCount: ov.markedCount || 0,
    attendedCount: ov.attendedCount || 0,
    averageAttendancePercentage: calculatePercentage(ov.attendedCount || 0, ov.markedCount || 0),
    belowThresholdStudentsCount,
    nearThresholdStudentsCount,
    repeatedAbsenceStudentsCount,
    lowThreshold: policy.lowThreshold,
  };
};

module.exports = {
  toObjectId,
  buildPeriodLabel,
  addDaysToDateKey,
  resolveAnalyticsScopeContext,
  buildAnalyticsMatch,
  runAttendanceFacet,
  loadScopedBatchesForAnalytics,
  hydrateEntityMaps,
  formatTrendRows,
  buildBatchComparisonList,
  formatStudentBreakdownList,
  formatOverviewSummary,
};
