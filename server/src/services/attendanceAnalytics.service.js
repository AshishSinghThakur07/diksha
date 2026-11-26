// server/src/services/attendanceAnalytics.service.js
// Centralized Attendance Analytics & Insights Service (Module 18).
// Single analytics orchestrator reading solely from Module 17 AttendanceSession records & linked DIKSHA entities.

const AttendanceSession = require('../models/AttendanceSession');
const Batch = require('../models/Batch');
const Student = require('../models/Student');
const StudentGuardian = require('../models/StudentGuardian');
const Timetable = require('../models/Timetable');
const Tutor = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { batchScopeFilter } = require('../authorization/accessContext');
const { resolveLinkedParentForUser } = require('./parent.policy');
const {
  DEFAULT_REPEATED_ABSENCES_THRESHOLD,
  SESSION_STATUS,
  calculatePercentage,
  calculateDelta,
  classifyAttendanceBand,
  summarizeRecords,
  aggregateStudentAttendance,
  parseDateInfo,
  monthBounds,
} = require('../attendance/calculations');
const {
  fullNameOf,
  assertAllowed,
  hydrateSessionDTOs,
} = require('./attendance.scope');
const {
  parse,
  objectIdSchema,
  baseAnalyticsFilterSchema,
  lowAttendanceQuerySchema,
  batchComparisonQuerySchema,
  analyticsReportQuerySchema,
} = require('../validators/attendanceAnalytics.validator');
const {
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
} = require('./attendanceAnalytics.helpers');
const { generateAttendanceInsights } = require('./attendanceInsights.service');

const MAX_EXPORT_ROWS = 500;

const emptyOverviewFacet = () => ({
  totalSessions: 0,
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
});

const buildDistributionSeries = (summary) => {
  const marked = summary.markedCount || 0;
  const rows = [
    { key: 'present', name: 'Present', count: summary.presentCount || 0 },
    { key: 'absent', name: 'Absent', count: summary.absentCount || 0 },
    { key: 'late', name: 'Late', count: summary.lateCount || 0 },
    { key: 'leave', name: 'Leave', count: summary.leaveCount || 0 },
  ];
  return rows.map((r) => ({
    ...r,
    percentage: calculatePercentage(r.count, marked) ?? 0,
  }));
};

const loadCoreAnalytics = async (access, rawQuery, schema = baseAnalyticsFilterSchema) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS);
  const query = parse(schema, rawQuery);
  const scopeCtx = await resolveAnalyticsScopeContext(access, query);
  const matchFilter = buildAnalyticsMatch(access, query, scopeCtx);

  const [facet, scopedBatches] = await Promise.all([
    runAttendanceFacet(access, matchFilter, query, scopeCtx.policy),
    loadScopedBatchesForAnalytics(access, query, scopeCtx.tutorScope),
  ]);

  const batchIds = new Set(scopedBatches.map((b) => String(b._id)));
  for (const b of facet.byBatch || []) batchIds.add(String(b._id));

  const subjectIds = (facet.bySubject || []).map((s) => s._id);
  const teacherIds = (facet.byTeacher || []).map((t) => t._id);
  const studentIds = (facet.students || []).map((st) => st._id);

  const entityMaps = await hydrateEntityMaps(access.instituteId, {
    batchIds: [...batchIds],
    subjectIds,
    teacherIds,
    studentIds,
  });

  // Active students & active batches count strictly inside the authorized scope
  const studentCountAnd = [{ archivedAt: null, status: 'active' }, batchScopeFilter(access)];
  if (query.branchId) studentCountAnd.push({ branchId: query.branchId });
  if (scopeCtx.tutorScope.isTutor || query.batchId) {
    const enrolledIds = new Set();
    for (const b of scopedBatches) {
      for (const s of b.students || []) enrolledIds.add(String(s.studentId));
    }
    studentCountAnd.push({ _id: { $in: [...enrolledIds] } });
  }
  const activeStudentsCount = await Student.countDocuments(
    studentCountAnd.length === 1 ? studentCountAnd[0] : { $and: studentCountAnd }
  ).byTenant(access.instituteId);

  const activeBatchesCount = scopedBatches.filter((b) => b.status === 'active').length;

  const ov = (facet.overall && facet.overall[0]) || emptyOverviewFacet();
  const batchComparisons = buildBatchComparisonList({
    facet,
    batchMap: entityMaps.batchMap,
    policy: scopeCtx.policy,
  });
  const studentBreakdown = formatStudentBreakdownList({
    rawStudents: facet.students || [],
    studentMap: entityMaps.studentMap,
    policy: scopeCtx.policy,
  });

  const dailyTrend = formatTrendRows(facet.daily || [], 'dateKey');
  const weeklyTrend = formatTrendRows(facet.weekly || [], 'weekKey');
  const monthlyTrend = formatTrendRows(facet.monthly || [], 'monthKey');
  const subjectSummaries = (facet.bySubject || []).map((s) => ({
    subjectId: String(s._id),
    subject: entityMaps.subjectMap.get(String(s._id)) || null,
    conductedSessions: s.conductedSessions,
    presentCount: s.presentCount,
    absentCount: s.absentCount,
    lateCount: s.lateCount,
    leaveCount: s.leaveCount,
    unmarkedCount: s.unmarkedCount || 0,
    markedCount: s.markedCount,
    attendedCount: s.attendedCount,
    attendancePercentage: calculatePercentage(s.attendedCount, s.markedCount),
  }));

  const summary = formatOverviewSummary({
    ov,
    activeStudentsCount,
    activeBatchesCount,
    studentBreakdown,
    policy: scopeCtx.policy,
  });

  return {
    query,
    scopeCtx,
    facet,
    entityMaps,
    summary,
    batchComparisons,
    studentBreakdown,
    subjectSummaries,
    dailyTrend,
    weeklyTrend,
    monthlyTrend,
  };
};

const getOverview = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  const scoredBatches = core.batchComparisons
    .filter((b) => b.markedCount > 0 && b.averageAttendancePercentage !== null)
    .sort((a, b) => b.averageAttendancePercentage - a.averageAttendancePercentage);

  const insights = generateAttendanceInsights({
    overviewSummary: core.summary,
    policy: core.scopeCtx.policy,
    monthlyTrend: core.monthlyTrend,
    weeklyTrend: core.weeklyTrend,
    batchComparisons: core.batchComparisons,
    subjectSummaries: core.subjectSummaries,
    studentBreakdown: core.studentBreakdown,
    periodLabel: core.scopeCtx.periodLabel,
    allowStudentDetails: true,
    isTutorScoped: core.scopeCtx.tutorScope.isTutor,
  });

  return {
    policy: core.scopeCtx.policy,
    dateWindow: core.scopeCtx.dateWindow,
    periodLabel: core.scopeCtx.periodLabel,
    summary: core.summary,
    statusDistribution: buildDistributionSeries(core.summary),
    bestBatches: scoredBatches.slice(0, 5),
    lowestBatches: [...scoredBatches].reverse().slice(0, 5),
    dailyTrend: core.dailyTrend,
    weeklyTrend: core.weeklyTrend,
    monthlyTrend: core.monthlyTrend,
    insights: insights.slice(0, 8),
  };
};

const getDailyAnalytics = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS);
  const query = parse(baseAnalyticsFilterSchema, rawQuery);
  const scopeCtx = await resolveAnalyticsScopeContext(access, query);
  const targetDateKey = query.date || scopeCtx.dateWindow.endKey || scopeCtx.policy.todayDateKey;
  const scopedQuery = { ...query, date: targetDateKey, month: undefined, startDate: undefined, endDate: undefined };
  const dailyCtx = {
    ...scopeCtx,
    dateWindow: { startKey: targetDateKey, endKey: targetDateKey, todayDateKey: scopeCtx.policy.todayDateKey, includeFuture: true },
  };
  const matchFilter = buildAnalyticsMatch(access, scopedQuery, dailyCtx);
  const facet = await runAttendanceFacet(access, matchFilter, scopedQuery, scopeCtx.policy);

  const entityMaps = await hydrateEntityMaps(access.instituteId, {
    batchIds: (facet.byBatch || []).map((b) => b._id),
    teacherIds: (facet.byTeacher || []).map((t) => t._id),
    subjectIds: (facet.bySubject || []).map((s) => s._id),
  });

  const ov = (facet.overall && facet.overall[0]) || emptyOverviewFacet();
  const byBatch = buildBatchComparisonList({ facet, batchMap: entityMaps.batchMap, policy: scopeCtx.policy });
  const byTeacher = (facet.byTeacher || []).map((t) => ({
    teacherId: String(t._id),
    teacher: entityMaps.teacherMap.get(String(t._id)) || null,
    conductedSessions: t.conductedSessions,
    markedSessions: t.markedSessions + t.finalizedSessions,
    draftSessions: t.draftSessions,
    presentCount: t.presentCount,
    absentCount: t.absentCount,
    lateCount: t.lateCount,
    leaveCount: t.leaveCount,
    markedCount: t.markedCount,
    attendedCount: t.attendedCount,
    attendancePercentage: calculatePercentage(t.attendedCount, t.markedCount),
  }));

  return {
    dateKey: targetDateKey,
    policy: scopeCtx.policy,
    summary: {
      classesConductedToday: ov.totalSessions,
      draftSessions: ov.draftSessions,
      markedSessions: ov.markedSessions,
      finalizedSessions: ov.finalizedSessions,
      presentCount: ov.presentCount,
      absentCount: ov.absentCount,
      lateCount: ov.lateCount,
      leaveCount: ov.leaveCount,
      unmarkedCount: ov.unmarkedCount,
      markedCount: ov.markedCount,
      attendedCount: ov.attendedCount,
      attendancePercentage: calculatePercentage(ov.attendedCount, ov.markedCount),
    },
    byBatch,
    byTeacher,
    statusDistribution: buildDistributionSeries(ov),
  };
};

const getWeeklyAnalytics = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  const weeks = core.weeklyTrend;
  let comparison = { currentWeek: null, previousWeek: null, delta: null, direction: 'insufficient_data' };

  if (weeks.length >= 2) {
    const curr = weeks[weeks.length - 1];
    const prev = weeks[weeks.length - 2];
    comparison = { currentWeek: curr, previousWeek: prev, ...calculateDelta(curr.attendancePercentage, prev.attendancePercentage) };
  } else if (weeks.length === 1 && core.scopeCtx.dateWindow.startKey && core.scopeCtx.dateWindow.endKey) {
    // Compare single selected week window against immediate preceding 7 days
    const prevEnd = addDaysToDateKey(core.scopeCtx.dateWindow.startKey, -1);
    const prevStart = addDaysToDateKey(core.scopeCtx.dateWindow.startKey, -7);
    if (prevStart && prevEnd) {
      const prevMatch = buildAnalyticsMatch(
        access,
        { ...core.query, date: undefined, month: undefined, startDate: prevStart, endDate: prevEnd },
        { ...core.scopeCtx, dateWindow: { startKey: prevStart, endKey: prevEnd, includeFuture: true } }
      );
      const prevFacet = await runAttendanceFacet(access, prevMatch, core.query, core.scopeCtx.policy);
      const prevOv = (prevFacet.overall && prevFacet.overall[0]) || emptyOverviewFacet();
      const prevPct = calculatePercentage(prevOv.attendedCount, prevOv.markedCount);
      comparison = {
        currentWeek: weeks[0],
        previousWeek: prevOv.totalSessions
          ? { weekKey: `${prevStart}..${prevEnd}`, sessionsCount: prevOv.totalSessions, ...prevOv, attendancePercentage: prevPct }
          : null,
        ...calculateDelta(weeks[0].attendancePercentage, prevPct),
      };
    }
  }

  return {
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    summary: core.summary,
    weeklyTrend: weeks,
    weekOverWeek: comparison,
    batchComparisons: core.batchComparisons,
    studentTrends: [...core.studentBreakdown].sort((a, b) => (a.attendancePercentage ?? 101) - (b.attendancePercentage ?? 101)).slice(0, 30),
  };
};

const getMonthlyAnalytics = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  const months = core.monthlyTrend;
  let monthOverMonth = { currentMonth: null, previousMonth: null, delta: null, direction: 'insufficient_data' };

  if (months.length >= 2) {
    const curr = months[months.length - 1];
    const prev = months[months.length - 2];
    monthOverMonth = { currentMonth: curr, previousMonth: prev, ...calculateDelta(curr.attendancePercentage, prev.attendancePercentage) };
  } else if (months.length === 1) {
    const [y, m] = months[0].monthKey.split('-').map((n) => parseInt(n, 10));
    const prevDate = new Date(Date.UTC(y, m - 2, 1));
    const prevMonthKey = `${prevDate.getUTCFullYear()}-${String(prevDate.getUTCMonth() + 1).padStart(2, '0')}`;
    const bounds = monthBounds(prevMonthKey);
    if (bounds) {
      const prevMatch = buildAnalyticsMatch(
        access,
        { ...core.query, month: prevMonthKey, date: undefined, startDate: undefined, endDate: undefined },
        { ...core.scopeCtx, dateWindow: { startKey: bounds.startKey, endKey: bounds.endKey, includeFuture: true } }
      );
      const prevFacet = await runAttendanceFacet(access, prevMatch, core.query, core.scopeCtx.policy);
      const prevOv = (prevFacet.overall && prevFacet.overall[0]) || emptyOverviewFacet();
      const prevPct = calculatePercentage(prevOv.attendedCount, prevOv.markedCount);
      monthOverMonth = {
        currentMonth: months[0],
        previousMonth: prevOv.totalSessions
          ? { monthKey: prevMonthKey, sessionsCount: prevOv.totalSessions, ...prevOv, attendancePercentage: prevPct }
          : null,
        ...calculateDelta(months[0].attendancePercentage, prevPct),
      };
    }
  }

  const scoredStudents = core.studentBreakdown.filter((st) => st.markedCount > 0 && st.attendancePercentage !== null);
  const highestAttendanceStudents = [...scoredStudents]
    .sort((a, b) => b.attendancePercentage - a.attendancePercentage || b.attendedCount - a.attendedCount)
    .slice(0, 10);
  const lowestAttendanceStudents = [...scoredStudents]
    .sort((a, b) => a.attendancePercentage - b.attendancePercentage || b.absentCount - a.absentCount)
    .slice(0, 10);

  return {
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    summary: core.summary,
    statusDistribution: buildDistributionSeries(core.summary),
    monthlyTrend: months,
    monthOverMonth,
    batchPerformance: core.batchComparisons,
    highestAttendanceStudents,
    lowestAttendanceStudents,
  };
};

const getBatchComparison = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery, batchComparisonQuerySchema);
  const { sortBy, page, limit } = core.query;

  const sorted = [...core.batchComparisons].sort((a, b) => {
    if (sortBy === 'percentage_desc') return (b.averageAttendancePercentage ?? -1) - (a.averageAttendancePercentage ?? -1);
    if (sortBy === 'sessions_desc') return b.conductedSessions - a.conductedSessions;
    if (sortBy === 'name_asc') return (a.batch?.name || '').localeCompare(b.batch?.name || '');
    return (a.averageAttendancePercentage ?? 101) - (b.averageAttendancePercentage ?? 101);
  });

  const total = sorted.length;
  const startIdx = (page - 1) * limit;
  const batches = sorted.slice(startIdx, startIdx + limit);

  return {
    policy: core.scopeCtx.policy,
    comparisonBasis: {
      academicSession: core.scopeCtx.academicSession
        ? { id: String(core.scopeCtx.academicSession._id), name: core.scopeCtx.academicSession.name, sessionCode: core.scopeCtx.academicSession.sessionCode }
        : null,
      startDate: core.scopeCtx.dateWindow.startKey,
      endDate: core.scopeCtx.dateWindow.endKey,
      periodLabel: core.scopeCtx.periodLabel,
      timezone: core.scopeCtx.policy.timezone,
    },
    batches,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const buildStudentDetailPayload = async ({ instituteId, studentDoc, rawRows, policy }) => {
  const hydrated = await hydrateSessionDTOs(instituteId, rawRows, { includeRecords: true });
  const agg = aggregateStudentAttendance(hydrated, studentDoc._id, {
    lateCountsAsPresentOverride: policy.lateCountsAsPresent,
    leaveCountsAsPresentOverride: policy.leaveCountsAsPresent,
    todayDateKey: policy.todayDateKey,
    includeFuture: policy.includeFuture,
  });
  const classification = classifyAttendanceBand(agg.summary.attendancePercentage, {
    lowThreshold: policy.lowThreshold,
    nearThresholdMargin: policy.nearThresholdMargin,
    absentCount: agg.summary.absentCount,
    repeatedAbsencesMin: policy.repeatedAbsencesMin,
  });

  return {
    student: {
      id: String(studentDoc._id),
      fullName: fullNameOf(studentDoc),
      admissionNumber: studentDoc.admissionNumber,
      branchId: String(studentDoc.branchId),
      status: studentDoc.status,
    },
    policy,
    ...classification,
    ...agg,
    absenceHistory: agg.history.filter((h) => h.status === 'absent' || h.status === 'late' || h.status === 'leave'),
  };
};

const getStudentAnalyticsById = async (access, studentId, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS);
  parse(objectIdSchema, studentId);
  const query = parse(baseAnalyticsFilterSchema, { ...rawQuery, studentId });
  const scopeCtx = await resolveAnalyticsScopeContext(access, query);

  const student = await Student.findOne({
    $and: [{ _id: studentId, archivedAt: null }, batchScopeFilter(access)],
  })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber branchId status')
    .lean();
  if (!student) throw AppError.notFound('Student not found.');

  const matchFilter = buildAnalyticsMatch(access, query, scopeCtx);
  const rows = await AttendanceSession.find(matchFilter)
    .byTenant(access.instituteId)
    .sort({ attendanceDate: -1 })
    .lean();

  const detail = await buildStudentDetailPayload({
    instituteId: access.instituteId,
    studentDoc: student,
    rawRows: rows,
    policy: scopeCtx.policy,
  });
  return {
    periodLabel: scopeCtx.periodLabel,
    ...detail,
  };
};

const getMyStudentAnalytics = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ_OWN);
  // Ignore any client-supplied studentId/teacherId probing query cleanly
  const safeInput = { ...(rawQuery || {}) };
  delete safeInput.studentId;
  const query = parse(baseAnalyticsFilterSchema, safeInput);
  const scopeCtx = await resolveAnalyticsScopeContext(access, query);

  const user = await User.findOne({ _id: access.userId, instituteId: access.instituteId, status: 'active' })
    .select('linkedStudentId')
    .lean();
  if (!user || !user.linkedStudentId) {
    return {
      linked: false,
      student: null,
      policy: scopeCtx.policy,
      summary: summarizeRecords([], scopeCtx.policy),
      monthlyCalendar: [],
      batchBreakdown: [],
      subjectBreakdown: [],
      weeklyTrend: [],
      monthlyTrend: [],
      history: [],
      absenceHistory: [],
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
      policy: scopeCtx.policy,
      summary: summarizeRecords([], scopeCtx.policy),
      monthlyCalendar: [],
      batchBreakdown: [],
      subjectBreakdown: [],
      weeklyTrend: [],
      monthlyTrend: [],
      history: [],
      absenceHistory: [],
    };
  }

  const match = {
    archivedAt: null,
    isHoliday: { $ne: true },
    sessionStatus: { $ne: SESSION_STATUS.CANCELLED },
    'records.studentId': student._id,
  };
  if (query.batchId) match.batchId = query.batchId;
  if (query.subjectId) match.subjectId = query.subjectId;
  if (query.academicSessionId) match.academicSessionId = query.academicSessionId;
  if (scopeCtx.dateWindow.startKey || scopeCtx.dateWindow.endKey) {
    match.dateKey = {};
    if (scopeCtx.dateWindow.startKey) match.dateKey.$gte = scopeCtx.dateWindow.startKey;
    if (scopeCtx.dateWindow.endKey) match.dateKey.$lte = scopeCtx.dateWindow.endKey;
  }

  const rows = await AttendanceSession.find(match).byTenant(access.instituteId).sort({ attendanceDate: -1 }).lean();
  const detail = await buildStudentDetailPayload({
    instituteId: access.instituteId,
    studentDoc: student,
    rawRows: rows,
    policy: scopeCtx.policy,
  });

  return {
    linked: true,
    periodLabel: scopeCtx.periodLabel,
    ...detail,
  };
};

const getMyParentChildrenAnalytics = async (access, rawQuery) => {
  assertAllowed(access, PERMISSIONS.ATTENDANCE_READ_OWN);
  const query = parse(baseAnalyticsFilterSchema, rawQuery);
  const scopeCtx = await resolveAnalyticsScopeContext(access, { ...query, studentId: undefined });
  const parent = await resolveLinkedParentForUser(access);

  const links = await StudentGuardian.find({ parentId: parent._id, status: 'active' })
    .byTenant(access.instituteId)
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();

  if (!links.length) {
    return { parentId: String(parent._id), policy: scopeCtx.policy, children: [] };
  }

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

  const match = {
    archivedAt: null,
    isHoliday: { $ne: true },
    sessionStatus: { $ne: SESSION_STATUS.CANCELLED },
    'records.studentId': { $in: studentIds },
  };
  if (query.batchId) match.batchId = query.batchId;
  if (query.academicSessionId) match.academicSessionId = query.academicSessionId;
  if (scopeCtx.dateWindow.startKey || scopeCtx.dateWindow.endKey) {
    match.dateKey = {};
    if (scopeCtx.dateWindow.startKey) match.dateKey.$gte = scopeCtx.dateWindow.startKey;
    if (scopeCtx.dateWindow.endKey) match.dateKey.$lte = scopeCtx.dateWindow.endKey;
  }

  const rows = await AttendanceSession.find(match).byTenant(access.instituteId).sort({ attendanceDate: -1 }).lean();
  const hydrated = await hydrateSessionDTOs(access.instituteId, rows, { includeRecords: true });

  // Also load child batch context cleanly
  const childBatches = await Batch.find({ 'students.studentId': { $in: studentIds }, archivedAt: null })
    .byTenant(access.instituteId)
    .select('name batchCode status students.studentId')
    .lean();

  const children = [];
  for (const link of targetLinks) {
    const st = studentMap.get(String(link.studentId));
    if (!st) continue;
    const agg = aggregateStudentAttendance(hydrated, st._id, {
      lateCountsAsPresentOverride: scopeCtx.policy.lateCountsAsPresent,
      leaveCountsAsPresentOverride: scopeCtx.policy.leaveCountsAsPresent,
      todayDateKey: scopeCtx.policy.todayDateKey,
      includeFuture: scopeCtx.policy.includeFuture,
    });
    const band = classifyAttendanceBand(agg.summary.attendancePercentage, {
      lowThreshold: scopeCtx.policy.lowThreshold,
      nearThresholdMargin: scopeCtx.policy.nearThresholdMargin,
      absentCount: agg.summary.absentCount,
      repeatedAbsencesMin: scopeCtx.policy.repeatedAbsencesMin,
    });

    const enrolledBatches = childBatches
      .filter((b) => (b.students || []).some((e) => String(e.studentId) === String(st._id)))
      .map((b) => ({ id: String(b._id), name: b.name, batchCode: b.batchCode, status: b.status }));

    children.push({
      student: {
        id: String(st._id),
        fullName: fullNameOf(st),
        admissionNumber: st.admissionNumber,
        branchId: String(st.branchId),
        status: st.status,
      },
      relation: link.relation,
      isPrimary: Boolean(link.isPrimary),
      enrolledBatches,
      ...band,
      warning: band.isBelowThreshold
        ? {
            code: 'CHILD_LOW_ATTENDANCE',
            message: `Attendance (${agg.summary.attendancePercentage}%) is below the ${scopeCtx.policy.lowThreshold}% threshold.`,
          }
        : null,
      ...agg,
      absenceHistory: agg.history.filter((h) => h.status === 'absent' || h.status === 'late' || h.status === 'leave'),
    });
  }

  return {
    parentId: String(parent._id),
    policy: scopeCtx.policy,
    periodLabel: scopeCtx.periodLabel,
    children,
  };
};

const getTeacherAnalytics = async (access, teacherIdOrMe, rawQuery) => {
  const isSelf = teacherIdOrMe === 'me';
  assertAllowed(access, isSelf ? PERMISSIONS.ATTENDANCE_READ_OWN : PERMISSIONS.ATTENDANCE_VIEW_ANALYTICS);
  const query = parse(baseAnalyticsFilterSchema, rawQuery);
  const scopeCtx = await resolveAnalyticsScopeContext(access, { ...query, teacherId: undefined });

  let tutorDoc = null;
  let assignedBatchIds = [];

  if (isSelf) {
    if (!scopeCtx.tutorScope.linked || !scopeCtx.tutorScope.tutor) {
      return {
        linked: false,
        tutor: null,
        policy: scopeCtx.policy,
        markingActivity: {
          expectedTimetableSlotsCount: 0,
          conductedSessionsCount: 0,
          sessionsMarkedCount: 0,
          draftSessionsCount: 0,
          finalizedSessionsCount: 0,
          awaitingMarkingCount: 0,
          markingCompletionRate: null,
        },
        studentAttendance: {
          markedCount: 0,
          presentCount: 0,
          absentCount: 0,
          lateCount: 0,
          leaveCount: 0,
          attendedCount: 0,
          averageAttendancePercentage: null,
        },
        assignedBatches: [],
        weeklyTrend: [],
        monthlyTrend: [],
        frequentAbsenceStudents: [],
      };
    }
    tutorDoc = scopeCtx.tutorScope.tutor;
    assignedBatchIds = scopeCtx.tutorScope.assignedBatchIds;
  } else {
    parse(objectIdSchema, teacherIdOrMe);
    if (scopeCtx.tutorScope.isTutor) {
      if (!scopeCtx.tutorScope.linked || String(scopeCtx.tutorScope.tutor._id) !== String(teacherIdOrMe)) {
        throw AppError.forbidden('You can only access your own teacher analytics.', {
          code: 'TUTOR_ANALYTICS_FORBIDDEN',
        });
      }
      tutorDoc = scopeCtx.tutorScope.tutor;
      assignedBatchIds = scopeCtx.tutorScope.assignedBatchIds;
    } else {
      tutorDoc = await Tutor.findOne({ _id: teacherIdOrMe, archivedAt: null })
        .byTenant(access.instituteId)
        .select('firstName middleName lastName employeeCode specialization status')
        .lean();
      if (!tutorDoc) throw AppError.notFound('Teacher not found.');
      if (!access.isInstituteWide) {
        const branchIds = [...access.branchGrants.keys()];
        const assigned = await TutorBranchAssignment.exists({
          tutorId: tutorDoc._id,
          branchId: { $in: branchIds },
        }).byTenant(access.instituteId);
        if (!assigned) throw AppError.notFound('Teacher not found.');
      }
      const batches = await Batch.find({
        'tutors.tutorId': tutorDoc._id,
        archivedAt: null,
        ...batchScopeFilter(access),
      })
        .byTenant(access.instituteId)
        .select('_id')
        .lean();
      assignedBatchIds = batches.map((b) => b._id);
    }
  }

  const batchFilterIds = query.batchId
    ? assignedBatchIds.filter((id) => String(id) === String(query.batchId))
    : assignedBatchIds;

  const assignedBatches = batchFilterIds.length
    ? await Batch.find({ _id: { $in: batchFilterIds }, archivedAt: null })
        .byTenant(access.instituteId)
        .select('name batchCode branchId status students')
        .lean()
    : [];

  const todayInfo = parseDateInfo(scopeCtx.policy.todayDateKey);
  const [todayTimetables, totalTeacherSlots] = batchFilterIds.length
    ? await Promise.all([
        Timetable.find({
          dayOfWeek: todayInfo.dayOfWeek,
          status: 'active',
          $or: [{ teacherId: tutorDoc._id }, { teacherId: null, batchId: { $in: batchFilterIds } }],
        })
          .byTenant(access.instituteId)
          .select('_id batchId')
          .lean(),
        Timetable.countDocuments({
          status: 'active',
          batchId: { $in: batchFilterIds },
          $or: [{ teacherId: tutorDoc._id }, { teacherId: null }],
        }).byTenant(access.instituteId),
      ])
    : [[], 0];

  const scopedQuery = {
    ...query,
    teacherId: undefined,
    batchId: query.batchId,
  };
  const teacherScopeCtx = {
    ...scopeCtx,
    tutorScope: {
      isTutor: true,
      linked: true,
      tutor: tutorDoc,
      assignedBatchIds: batchFilterIds,
    },
  };

  const matchFilter = buildAnalyticsMatch(access, scopedQuery, teacherScopeCtx);
  const facet = batchFilterIds.length
    ? await runAttendanceFacet(access, matchFilter, scopedQuery, scopeCtx.policy)
    : {};

  const entityMaps = await hydrateEntityMaps(access.instituteId, {
    batchIds: batchFilterIds,
    studentIds: (facet.students || []).map((s) => s._id),
  });

  const ov = (facet.overall && facet.overall[0]) || emptyOverviewFacet();
  const markedPlusFinalized = (ov.markedSessions || 0) + (ov.finalizedSessions || 0);
  const todayMarkedSlots = await AttendanceSession.countDocuments({
    batchId: { $in: batchFilterIds },
    dateKey: scopeCtx.policy.todayDateKey,
    timetableEntryId: { $in: todayTimetables.map((t) => t._id) },
    archivedAt: null,
  }).byTenant(access.instituteId);
  const todayPendingSlots = Math.max(0, todayTimetables.length - todayMarkedSlots);
  const totalSessionsAndPending = ov.totalSessions + todayPendingSlots;

  const batchComparisons = buildBatchComparisonList({
    facet,
    batchMap: entityMaps.batchMap,
    policy: scopeCtx.policy,
  });
  const studentBreakdown = formatStudentBreakdownList({
    rawStudents: facet.students || [],
    studentMap: entityMaps.studentMap,
    policy: scopeCtx.policy,
  });
  const frequentAbsenceStudents = studentBreakdown
    .filter((s) => s.isRepeatedAbsence || s.isBelowThreshold)
    .sort((a, b) => b.absentCount - a.absentCount || (a.attendancePercentage ?? 101) - (b.attendancePercentage ?? 101))
    .slice(0, 20);

  return {
    linked: true,
    tutor: {
      id: String(tutorDoc._id),
      fullName: fullNameOf(tutorDoc),
      employeeCode: tutorDoc.employeeCode || '',
      specialization: tutorDoc.specialization || '',
    },
    policy: scopeCtx.policy,
    periodLabel: scopeCtx.periodLabel,
    markingActivity: {
      expectedTimetableSlotsCount: totalTeacherSlots,
      conductedSessionsCount: ov.totalSessions,
      sessionsMarkedCount: markedPlusFinalized,
      draftSessionsCount: ov.draftSessions,
      finalizedSessionsCount: ov.finalizedSessions,
      todayPendingTimetableSlotsCount: todayPendingSlots,
      awaitingMarkingCount: (ov.draftSessions || 0) + todayPendingSlots,
      markingCompletionRate: calculatePercentage(markedPlusFinalized, totalSessionsAndPending),
    },
    studentAttendance: {
      markedCount: ov.markedCount,
      unmarkedCount: ov.unmarkedCount,
      presentCount: ov.presentCount,
      absentCount: ov.absentCount,
      lateCount: ov.lateCount,
      leaveCount: ov.leaveCount,
      attendedCount: ov.attendedCount,
      averageAttendancePercentage: calculatePercentage(ov.attendedCount, ov.markedCount),
    },
    assignedBatches: assignedBatches.map((b) => {
      const comp = batchComparisons.find((x) => x.batchId === String(b._id));
      return comp || {
        batchId: String(b._id),
        batch: entityMaps.batchMap.get(String(b._id)) || null,
        studentCount: (b.students || []).length,
        conductedSessions: 0,
        markedCount: 0,
        averageAttendancePercentage: null,
      };
    }),
    weeklyTrend: formatTrendRows(facet.weekly || [], 'weekKey'),
    monthlyTrend: formatTrendRows(facet.monthly || [], 'monthKey'),
    frequentAbsenceStudents,
  };
};

const getSubjectAnalytics = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  const subBatchIds = [...new Set((core.facet.bySubjectBatch || []).map((x) => String(x._id.batchId)))];
  const batchMaps = await hydrateEntityMaps(access.instituteId, { batchIds: subBatchIds });

  const subjectTaggedSessions = core.subjectSummaries.reduce((sum, s) => sum + s.conductedSessions, 0);
  const untaggedSessions = Math.max(0, core.summary.conductedSessions - subjectTaggedSessions);

  const bySubjectBatch = (core.facet.bySubjectBatch || []).map((sb) => ({
    subjectId: String(sb._id.subjectId),
    subject: core.entityMaps.subjectMap.get(String(sb._id.subjectId)) || null,
    batchId: String(sb._id.batchId),
    batch: batchMaps.batchMap.get(String(sb._id.batchId)) || null,
    conductedSessions: sb.conductedSessions,
    presentCount: sb.presentCount,
    absentCount: sb.absentCount,
    lateCount: sb.lateCount,
    leaveCount: sb.leaveCount,
    markedCount: sb.markedCount,
    attendedCount: sb.attendedCount,
    attendancePercentage: calculatePercentage(sb.attendedCount, sb.markedCount),
  }));

  return {
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    coverage: {
      totalConductedSessions: core.summary.conductedSessions,
      subjectTaggedSessions,
      untaggedDailySessions: untaggedSessions,
      dependencyNote:
        untaggedSessions > 0
          ? `${untaggedSessions} daily session(s) have no subjectId and are intentionally excluded from subject metrics.`
          : 'All conducted sessions in scope include subject attribution.',
    },
    subjects: core.subjectSummaries.sort((a, b) => (a.attendancePercentage ?? 101) - (b.attendancePercentage ?? 101)),
    batchSubjectComparison: bySubjectBatch,
  };
};

const getLowAttendance = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery, lowAttendanceQuerySchema);
  const { band, page, limit } = core.query;

  const filtered = core.studentBreakdown.filter((st) => {
    if (st.markedCount === 0) return false; // Never flag purely unmarked students
    if (band === 'below') return st.isBelowThreshold;
    if (band === 'near') return st.isNearThreshold;
    if (band === 'healthy') return st.isHealthy;
    if (band === 'repeated_absences') return st.isRepeatedAbsence;
    return st.isBelowThreshold || st.isNearThreshold || st.isRepeatedAbsence;
  });

  filtered.sort((a, b) => (a.attendancePercentage ?? 101) - (b.attendancePercentage ?? 101) || b.absentCount - a.absentCount);

  const total = filtered.length;
  const startIdx = (page - 1) * limit;
  const students = filtered.slice(startIdx, startIdx + limit);

  return {
    policy: core.scopeCtx.policy,
    band,
    periodLabel: core.scopeCtx.periodLabel,
    counts: {
      totalEvaluated: core.studentBreakdown.filter((s) => s.markedCount > 0).length,
      belowThreshold: core.studentBreakdown.filter((s) => s.isBelowThreshold).length,
      nearThreshold: core.studentBreakdown.filter((s) => s.isNearThreshold).length,
      healthy: core.studentBreakdown.filter((s) => s.isHealthy).length,
      repeatedAbsences: core.studentBreakdown.filter((s) => s.isRepeatedAbsence).length,
    },
    batchSummary: core.batchComparisons.filter((b) => b.markedCount > 0),
    students,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getTrends = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  return {
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    dailyTrend: core.dailyTrend,
    weeklyTrend: core.weeklyTrend,
    monthlyTrend: core.monthlyTrend,
    statusDistribution: buildDistributionSeries(core.summary),
    batchComparison: core.batchComparisons,
    subjectComparison: core.subjectSummaries,
  };
};

const getInsights = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery);
  const insights = generateAttendanceInsights({
    overviewSummary: core.summary,
    policy: core.scopeCtx.policy,
    monthlyTrend: core.monthlyTrend,
    weeklyTrend: core.weeklyTrend,
    batchComparisons: core.batchComparisons,
    subjectSummaries: core.subjectSummaries,
    studentBreakdown: core.studentBreakdown,
    periodLabel: core.scopeCtx.periodLabel,
    allowStudentDetails: true,
    isTutorScoped: core.scopeCtx.tutorScope.isTutor,
  });

  return {
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    generatedAt: new Date().toISOString(),
    insights,
  };
};

const getAnalyticsReports = async (access, rawQuery) => {
  const core = await loadCoreAnalytics(access, rawQuery, analyticsReportQuerySchema);
  const { reportType, page, limit, exportMode } = core.query;

  let allRows = [];
  if (reportType === 'batch') {
    allRows = core.batchComparisons.map((b) => ({
      batchId: b.batchId,
      name: b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId,
      studentCount: b.studentCount,
      conductedSessions: b.conductedSessions,
      presentCount: b.presentCount,
      absentCount: b.absentCount,
      lateCount: b.lateCount,
      leaveCount: b.leaveCount,
      markedCount: b.markedCount,
      attendancePercentage: b.averageAttendancePercentage,
      trendDirection: b.trendDirection,
    }));
  } else if (reportType === 'student' || reportType === 'low_attendance') {
    const base =
      reportType === 'low_attendance'
        ? core.studentBreakdown.filter((s) => s.markedCount > 0 && (s.isBelowThreshold || s.isRepeatedAbsence))
        : core.studentBreakdown;
    allRows = base
      .sort((a, b) => (a.attendancePercentage ?? 101) - (b.attendancePercentage ?? 101))
      .map((s) => ({
        studentId: s.studentId,
        fullName: s.student?.fullName || s.studentId,
        admissionNumber: s.student?.admissionNumber || '',
        sessionsCount: s.sessionsCount,
        presentCount: s.presentCount,
        absentCount: s.absentCount,
        lateCount: s.lateCount,
        leaveCount: s.leaveCount,
        markedCount: s.markedCount,
        attendancePercentage: s.attendancePercentage,
        band: s.band,
      }));
  } else if (reportType === 'teacher_activity') {
    allRows = (core.facet.byTeacher || []).map((t) => ({
      teacherId: String(t._id),
      fullName: core.entityMaps.teacherMap.get(String(t._id))?.fullName || String(t._id),
      conductedSessions: t.conductedSessions,
      markedSessions: t.markedSessions + t.finalizedSessions,
      draftSessions: t.draftSessions,
      finalizedSessions: t.finalizedSessions,
      markingCompletionRate: calculatePercentage(t.markedSessions + t.finalizedSessions, t.conductedSessions),
      studentAttendancePercentage: calculatePercentage(t.attendedCount, t.markedCount),
    }));
  } else if (reportType === 'weekly') {
    allRows = core.weeklyTrend;
  } else if (reportType === 'monthly') {
    allRows = core.monthlyTrend;
  } else {
    // 'institute', 'daily', 'date_range'
    allRows = core.dailyTrend;
  }

  const total = allRows.length;
  let rows;
  let truncated = false;
  if (exportMode === 'export') {
    const cap = Math.min(limit || MAX_EXPORT_ROWS, MAX_EXPORT_ROWS);
    rows = allRows.slice(0, cap);
    truncated = total > cap;
  } else {
    const startIdx = (page - 1) * limit;
    rows = allRows.slice(startIdx, startIdx + limit);
  }

  return {
    reportType,
    policy: core.scopeCtx.policy,
    periodLabel: core.scopeCtx.periodLabel,
    summary: core.summary,
    rows,
    truncated,
    maxExportRows: MAX_EXPORT_ROWS,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = {
  getOverview,
  getDailyAnalytics,
  getWeeklyAnalytics,
  getMonthlyAnalytics,
  getBatchComparison,
  getStudentAnalyticsById,
  getMyStudentAnalytics,
  getMyParentChildrenAnalytics,
  getTeacherAnalytics,
  getSubjectAnalytics,
  getLowAttendance,
  getTrends,
  getInsights,
  getAnalyticsReports,
  DEFAULT_REPEATED_ABSENCES_THRESHOLD,
};
