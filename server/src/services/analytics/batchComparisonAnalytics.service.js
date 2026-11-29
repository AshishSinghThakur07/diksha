// server/src/services/analytics/batchComparisonAnalytics.service.js
// Paginated Enrolled Student Comparison, Top Performers & Non-Punitive Insights (Module 35 Sprint 7).

const Result = require('../../models/Result');
const Student = require('../../models/Student');
const {
  OFFICIAL_RESULT_STATUSES,
  round2,
  buildResultScopeMatch,
} = require('./batchAnalyticsAccess.service');
const { getBatchAttendanceMetrics } = require('./batchAttendanceAnalytics.service');

const compareNullableNumbers = (a, b, dir = 'desc') => {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  return dir === 'asc' ? a - b : b - a;
};

const buildNonPunitiveInsights = ({
  overview = null,
  academicSummary = null,
  attendanceSummary = null,
  supportWatchlist = [],
  totalStudents = 0,
}) => {
  const insights = [];
  if (totalStudents === 0) {
    insights.push({
      code: 'empty_batch_roster',
      category: 'roster',
      severity: 'info',
      message: 'No students are enrolled in this batch yet. Enroll students to unlock performance and attendance tracking.',
    });
    return insights;
  }

  if (academicSummary && !academicSummary.sufficientData) {
    insights.push({
      code: 'insufficient_academic_data',
      category: 'academic',
      severity: 'info',
      message: 'No published or finalized results match the selected filters yet.',
    });
  } else if (academicSummary?.sufficientTrendHistory) {
    if (academicSummary.improvementDelta >= 5) {
      insights.push({
        code: 'positive_score_trend',
        category: 'academic',
        severity: 'positive',
        message: `Batch average improved by +${academicSummary.improvementDelta}% across evaluated events.`,
      });
    } else if (academicSummary.improvementDelta <= -5) {
      insights.push({
        code: 'declining_score_trend',
        category: 'academic',
        severity: 'attention',
        message: `Batch average shifted by ${academicSummary.improvementDelta}% across recent events; consider topic revision.`,
      });
    }
  }

  if (overview?.pendingManualEvaluationsCount > 0) {
    insights.push({
      code: 'pending_manual_review',
      category: 'operations',
      severity: 'attention',
      message: `${overview.pendingManualEvaluationsCount} submission(s) have pending manual review before full results finalize.`,
    });
  }

  if (attendanceSummary?.lowAttendanceStudentsCount > 0) {
    insights.push({
      code: 'attendance_follow_up',
      category: 'attendance',
      severity: 'attention',
      message: `${attendanceSummary.lowAttendanceStudentsCount} student(s) are below the ${attendanceSummary.lowAttendanceThreshold}% attendance threshold for follow-up.`,
    });
  }

  const academicSupportCount = supportWatchlist.filter((s) => s.flags.includes('needs_academic_support')).length;
  if (academicSupportCount > 0) {
    insights.push({
      code: 'academic_support_group',
      category: 'academic',
      severity: 'attention',
      message: `${academicSupportCount} student(s) scored below threshold across 2+ official evaluations and may benefit from extra practice.`,
    });
  }

  return insights;
};

const getBatchStudentComparisonAndInsights = async ({
  instituteId,
  batchId,
  enrolledStudentIds = [],
  filters = {},
  studentAttendanceMap = null,
  overview = null,
  academicSummary = null,
  attendanceSummary = null,
}) => {
  if (!enrolledStudentIds.length) {
    return {
      studentComparison: {
        items: [],
        pagination: { page: 1, limit: filters.limit || 10, totalItems: 0, totalPages: 1 },
      },
      topPerformers: [],
      supportWatchlist: [],
      batchInsights: buildNonPunitiveInsights({ totalStudents: 0 }),
    };
  }

  const attendanceThreshold = Number(filters.attendanceThreshold) || 75;
  const supportThreshold = Number(filters.supportThreshold) || 40;
  const baseResultMatch = buildResultScopeMatch({ batchId, enrolledStudentIds, filters });

  const [students, officialResults, attendanceRes] = await Promise.all([
    Student.find({ _id: { $in: enrolledStudentIds }, archivedAt: null })
      .byTenant(instituteId)
      .select('_id firstName lastName admissionNumber rollNumber status')
      .lean(),
    Result.find({
      ...baseResultMatch,
      studentId: { $in: enrolledStudentIds },
      status: { $in: OFFICIAL_RESULT_STATUSES },
      isProvisional: false,
    })
      .byTenant(instituteId)
      .select('studentId percentage passed')
      .lean(),
    studentAttendanceMap
      ? Promise.resolve({ studentAttendanceMap, attendanceSummary })
      : getBatchAttendanceMetrics({ instituteId, batchId, enrolledStudentIds, filters }),
  ]);

  const attMap = attendanceRes.studentAttendanceMap;
  const resolvedAttSummary = attendanceSummary || attendanceRes.attendanceSummary;

  const resultStatsMap = new Map();
  for (const r of officialResults) {
    const sid = String(r.studentId);
    const entry = resultStatsMap.get(sid) || { count: 0, sumPct: 0, highest: -Infinity, passCount: 0 };
    const pct = Number(r.percentage) || 0;
    entry.count += 1;
    entry.sumPct += pct;
    if (pct > entry.highest) entry.highest = pct;
    if (r.passed) entry.passCount += 1;
    resultStatsMap.set(sid, entry);
  }

  const allRows = students.map((st) => {
    const sid = String(st._id);
    const studentName = [st.firstName, st.lastName].filter(Boolean).join(' ').trim() || st.admissionNumber || 'Student';
    const rStat = resultStatsMap.get(sid) || null;
    const aStat = attMap.get(sid) || null;

    const completedCount = rStat?.count || 0;
    const averagePercentage = rStat ? round2(rStat.sumPct / rStat.count) : null;
    const highestPercentage = rStat ? round2(rStat.highest) : null;
    const passRatePercentage = rStat ? round2((rStat.passCount / rStat.count) * 100) : null;
    const markedSessions = aStat?.markedCount || 0;
    const attendancePercentage = aStat ? aStat.attendancePercentage : null;

    const flags = [];
    if (markedSessions >= 1 && attendancePercentage !== null && attendancePercentage < attendanceThreshold) {
      flags.push('low_attendance');
    }
    if (completedCount >= 2 && averagePercentage !== null && averagePercentage < supportThreshold) {
      flags.push('needs_academic_support');
    }
    if (completedCount === 0) {
      flags.push('no_evaluations_yet');
    }

    return {
      studentId: sid,
      studentName,
      admissionNumber: st.admissionNumber || '',
      rollNumber: st.rollNumber || '',
      status: st.status || 'active',
      completedCount,
      averagePercentage,
      highestPercentage,
      passRatePercentage,
      markedSessions,
      attendancePercentage,
      flags,
      isTopPerformer: false,
    };
  });

  const eligibleTop = allRows
    .filter((row) => row.completedCount >= 2 && row.averagePercentage !== null && row.averagePercentage >= 75)
    .sort((a, b) => compareNullableNumbers(a.averagePercentage, b.averagePercentage, 'desc') || a.studentName.localeCompare(b.studentName))
    .slice(0, 5);

  const topIdSet = new Set(eligibleTop.slice(0, 3).map((x) => x.studentId));
  for (const row of allRows) {
    if (topIdSet.has(row.studentId)) row.isTopPerformer = true;
  }

  const topPerformers = eligibleTop.map((row, idx) => ({
    rank: idx + 1,
    studentId: row.studentId,
    studentName: row.studentName,
    admissionNumber: row.admissionNumber,
    averagePercentage: row.averagePercentage,
    attendancePercentage: row.attendancePercentage,
    completedCount: row.completedCount,
  }));

  const supportWatchlist = allRows
    .filter((row) => row.flags.includes('low_attendance') || row.flags.includes('needs_academic_support'))
    .sort((a, b) => compareNullableNumbers(a.averagePercentage, b.averagePercentage, 'asc'))
    .slice(0, 15)
    .map((row) => ({
      studentId: row.studentId,
      studentName: row.studentName,
      admissionNumber: row.admissionNumber,
      averagePercentage: row.averagePercentage,
      attendancePercentage: row.attendancePercentage,
      completedCount: row.completedCount,
      flags: row.flags,
    }));

  // Search & sort pagination
  const searchLower = (filters.search || '').toLowerCase();
  const filteredRows = searchLower
    ? allRows.filter(
      (r) =>
        r.studentName.toLowerCase().includes(searchLower) ||
          r.admissionNumber.toLowerCase().includes(searchLower)
    )
    : [...allRows];

  const sortBy = filters.sortBy || 'averagePercentage';
  const sortDir = filters.sortDir === 'asc' ? 'asc' : 'desc';

  filteredRows.sort((a, b) => {
    if (sortBy === 'studentName') {
      const cmp = a.studentName.localeCompare(b.studentName);
      return sortDir === 'asc' ? cmp : -cmp;
    }
    const primary = compareNullableNumbers(a[sortBy], b[sortBy], sortDir);
    if (primary !== 0) return primary;
    return a.studentName.localeCompare(b.studentName);
  });

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.max(1, Math.min(50, Number(filters.limit) || 10));
  const totalItems = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * limit;

  return {
    studentComparison: {
      items: filteredRows.slice(startIdx, startIdx + limit),
      pagination: {
        page: safePage,
        limit,
        totalItems,
        totalPages,
      },
    },
    topPerformers,
    supportWatchlist,
    batchInsights: buildNonPunitiveInsights({
      overview,
      academicSummary,
      attendanceSummary: resolvedAttSummary,
      supportWatchlist,
      totalStudents: allRows.length,
    }),
  };
};

module.exports = {
  getBatchStudentComparisonAndInsights,
};
