// server/src/services/analytics/batchAttendanceAnalytics.service.js
// Batch Attendance Analytics reusing Module 17 AttendanceSession & calculations (Module 35 Sprint 5).

const AttendanceSession = require('../../models/AttendanceSession');
const {
  SESSION_STATUS,
  DEFAULT_LOW_ATTENDANCE_THRESHOLD,
  isMarkedStatus,
  isAttendedStatus,
  calculatePercentage,
  calculateDelta,
  classifyAttendanceBand,
  summarizeRecords,
} = require('../../attendance/calculations');
const { toOid } = require('./batchAnalyticsAccess.service');

const getBatchAttendanceMetrics = async ({ instituteId, batchId, enrolledStudentIds = [], filters = {} }) => {
  const lowThreshold = Number(filters.attendanceThreshold) || DEFAULT_LOW_ATTENDANCE_THRESHOLD;
  const enrolledSet = enrolledStudentIds.length > 0 ? new Set(enrolledStudentIds.map(String)) : null;

  const sessionQuery = {
    batchId: toOid(batchId),
    archivedAt: null,
    isHoliday: false,
    sessionStatus: { $ne: SESSION_STATUS.CANCELLED },
  };
  if (filters.academicSessionId) sessionQuery.academicSessionId = toOid(filters.academicSessionId);
  if (filters.subjectId) sessionQuery.subjectId = toOid(filters.subjectId);
  if (filters.dateFromKey || filters.dateToKey) {
    sessionQuery.dateKey = {};
    if (filters.dateFromKey) sessionQuery.dateKey.$gte = filters.dateFromKey;
    if (filters.dateToKey) sessionQuery.dateKey.$lte = filters.dateToKey;
  }

  const sessions = await AttendanceSession.find(sessionQuery)
    .byTenant(instituteId)
    .select('_id dateKey attendanceDate sessionStatus lateCountsAsPresent records')
    .sort({ dateKey: 1, attendanceDate: 1 })
    .lean();

  let finalizedSessionCount = 0;
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  let leaveCount = 0;
  let unmarkedCount = 0;
  let attendedCount = 0;
  let markedCount = 0;

  const dateMap = new Map();
  const studentMap = new Map();

  for (const session of sessions) {
    if (session.sessionStatus === SESSION_STATUS.FINALIZED) finalizedSessionCount += 1;
    const lateCountsAsPresent = session.lateCountsAsPresent !== false;

    const scopedRecords = enrolledSet
      ? (session.records || []).filter((r) => r?.studentId && enrolledSet.has(String(r.studentId)))
      : (session.records || []);

    const summary = summarizeRecords(scopedRecords, { lateCountsAsPresent });
    presentCount += summary.presentCount;
    lateCount += summary.lateCount;
    absentCount += summary.absentCount;
    leaveCount += summary.leaveCount;
    unmarkedCount += summary.unmarkedCount;
    attendedCount += summary.attendedCount;
    markedCount += summary.markedCount;

    const dEntry = dateMap.get(session.dateKey) || {
      dateKey: session.dateKey,
      sessionCount: 0,
      presentCount: 0,
      lateCount: 0,
      absentCount: 0,
      leaveCount: 0,
      attendedCount: 0,
      markedCount: 0,
    };
    dEntry.sessionCount += 1;
    dEntry.presentCount += summary.presentCount;
    dEntry.lateCount += summary.lateCount;
    dEntry.absentCount += summary.absentCount;
    dEntry.leaveCount += summary.leaveCount;
    dEntry.attendedCount += summary.attendedCount;
    dEntry.markedCount += summary.markedCount;
    dateMap.set(session.dateKey, dEntry);

    for (const rec of scopedRecords) {
      if (!rec?.studentId) continue;
      const sid = String(rec.studentId);
      const stEntry = studentMap.get(sid) || {
        studentId: sid,
        markedCount: 0,
        attendedCount: 0,
        presentCount: 0,
        lateCount: 0,
        absentCount: 0,
        leaveCount: 0,
        attendancePercentage: null,
      };
      if (isMarkedStatus(rec.status)) {
        stEntry.markedCount += 1;
        if (rec.status === 'present') stEntry.presentCount += 1;
        else if (rec.status === 'late') stEntry.lateCount += 1;
        else if (rec.status === 'absent') stEntry.absentCount += 1;
        else if (rec.status === 'leave') stEntry.leaveCount += 1;
        if (isAttendedStatus(rec.status, { lateCountsAsPresent })) {
          stEntry.attendedCount += 1;
        }
      }
      studentMap.set(sid, stEntry);
    }
  }

  let lowAttendanceStudentsCount = 0;
  for (const stEntry of studentMap.values()) {
    stEntry.attendancePercentage = calculatePercentage(stEntry.attendedCount, stEntry.markedCount);
    if (stEntry.markedCount >= 1 && stEntry.attendancePercentage !== null && stEntry.attendancePercentage < lowThreshold) {
      lowAttendanceStudentsCount += 1;
    }
  }

  const attendanceTrend = [...dateMap.values()]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((day) => ({
      ...day,
      attendancePercentage: calculatePercentage(day.attendedCount, day.markedCount),
    }));

  const batchAttendancePercentage = calculatePercentage(attendedCount, markedCount);
  const bandInfo = classifyAttendanceBand(batchAttendancePercentage, {
    lowThreshold,
    absentCount,
  });
  const trendDelta = attendanceTrend.length >= 2
    ? calculateDelta(attendanceTrend[attendanceTrend.length - 1].attendancePercentage, attendanceTrend[0].attendancePercentage)
    : { delta: null, direction: 'insufficient_data' };

  return {
    attendanceSummary: {
      sessionCount: sessions.length,
      finalizedSessionCount,
      markedRecordsCount: markedCount,
      unmarkedRecordsCount: unmarkedCount,
      presentCount,
      lateCount,
      absentCount,
      leaveCount,
      attendedCount,
      batchAttendancePercentage,
      attendanceDelta: trendDelta.delta,
      attendanceTrendDirection: trendDelta.direction,
      lowAttendanceThreshold: lowThreshold,
      lowAttendanceStudentsCount,
      band: bandInfo.band,
      sufficientData: markedCount > 0,
    },
    attendanceTrend,
    studentAttendanceMap: studentMap,
  };
};

module.exports = {
  getBatchAttendanceMetrics,
};
