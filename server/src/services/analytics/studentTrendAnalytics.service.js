// server/src/services/analytics/studentTrendAnalytics.service.js
// Chronological Score Trends, Progress Delta & Attendance Correlation Analytics (Module 34).

const Result = require('../../models/Result');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const { roundMarks } = require('../mcq/mcqContracts');
const { getChildAttendanceSummariesMap } = require('../attendance.service');
const accessSvc = require('./studentAnalyticsAccess.service');
const { buildStudentResultBaseMatch } = require('./studentAnalytics.service');

const getScoreTrendsAndProgress = async ({
  access,
  instituteId,
  studentId,
  isStaff = false,
  filters = {},
}) => {
  const statuses = accessSvc.getAllowedResultStatuses({
    isStaff,
    includeUnpublishedFinalized: filters.includeUnpublishedFinalized !== false,
  });

  const baseMatch = buildStudentResultBaseMatch({ instituteId, studentId, statuses, filters });
  baseMatch.isProvisional = false;

  const docs = await Result.find(baseMatch)
    .byTenant(instituteId)
    .select('title sourceType obtainedMarks maximumMarks percentage grade passed publishedAt finalizedAt createdAt')
    .lean();

  const sorted = [...docs]
    .map((d) => ({
      doc: d,
      recordedAt: new Date(d.publishedAt || d.finalizedAt || d.createdAt),
    }))
    .sort((a, b) => a.recordedAt - b.recordedAt || String(a.doc._id).localeCompare(String(b.doc._id)));

  const series = sorted.map(({ doc, recordedAt }) => ({
    resultId: String(doc._id),
    label: doc.title,
    dateLabel: recordedAt.toISOString().slice(0, 10),
    recordedAt: recordedAt.toISOString(),
    sourceType: doc.sourceType,
    obtainedMarks: doc.obtainedMarks,
    maximumMarks: doc.maximumMarks,
    percentage: Number(doc.percentage || 0),
    grade: doc.grade || '',
    passed: Boolean(doc.passed),
  }));

  let progress = {
    sufficientData: false,
    observationCount: series.length,
    earlierAveragePercentage: null,
    recentAveragePercentage: null,
    improvementDelta: null,
    latestDelta: null,
    trendDirection: 'insufficient_data',
  };

  if (series.length >= 2) {
    const mid = Math.floor(series.length / 2);
    const firstHalf = series.slice(0, mid);
    const secondHalf = series.slice(mid);
    const avgFirst = firstHalf.reduce((s, r) => s + r.percentage, 0) / firstHalf.length;
    const avgSecond = secondHalf.reduce((s, r) => s + r.percentage, 0) / secondHalf.length;
    const delta = roundMarks(avgSecond - avgFirst, 2);
    const latestDelta = roundMarks(series[series.length - 1].percentage - series[series.length - 2].percentage, 2);

    let trendDirection = 'steady';
    if (delta >= 2) trendDirection = 'improving';
    else if (delta <= -2) trendDirection = 'declining';

    progress = {
      sufficientData: true,
      observationCount: series.length,
      earlierAveragePercentage: roundMarks(avgFirst, 2),
      recentAveragePercentage: roundMarks(avgSecond, 2),
      improvementDelta: delta,
      latestDelta,
      trendDirection,
    };
  }

  // Permission-gated Attendance Correlation via Module 17/18
  const canViewAttendance =
    roleHasPermission(access.role, PERMISSIONS.ATTENDANCE_READ) ||
    roleHasPermission(access.role, PERMISSIONS.ATTENDANCE_READ_OWN);

  let attendanceCorrelation = {
    permitted: canViewAttendance,
    available: false,
    reason: canViewAttendance ? 'insufficient_data' : 'permission_denied',
    totalSessions: 0,
    attendancePercentage: null,
    averageAcademicPercentage: null,
  };

  if (canViewAttendance) {
    const attMap = await getChildAttendanceSummariesMap(instituteId, [String(studentId)]);
    const attSummary = attMap.get(String(studentId)) || null;
    const totalSessions = Number(attSummary?.markedSessions ?? attSummary?.totalSessions ?? 0);
    const attPct = attSummary?.attendancePercentage ?? null;
    const avgAcademic =
      series.length > 0 ? roundMarks(series.reduce((s, r) => s + r.percentage, 0) / series.length, 2) : null;

    if (totalSessions >= 3 && attPct !== null && series.length >= 1) {
      attendanceCorrelation = {
        permitted: true,
        available: true,
        reason: 'ok',
        totalSessions,
        attendancePercentage: roundMarks(attPct, 2),
        averageAcademicPercentage: avgAcademic,
      };
    } else {
      attendanceCorrelation = {
        permitted: true,
        available: false,
        reason: 'insufficient_data',
        totalSessions,
        attendancePercentage: attPct !== null ? roundMarks(attPct, 2) : null,
        averageAcademicPercentage: avgAcademic,
      };
    }
  }

  return {
    series,
    progress,
    attendanceCorrelation,
  };
};

module.exports = {
  getScoreTrendsAndProgress,
};
