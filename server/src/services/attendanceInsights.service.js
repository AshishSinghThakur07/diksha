// server/src/services/attendanceInsights.service.js
// Modular rule-based insight generator for Module 18 Attendance Analytics.
// All insights are deterministic, backed directly by aggregated metrics & periods, and respect caller RBAC.

const { calculateDelta } = require('../attendance/calculations');

const buildInsightId = (...parts) =>
  parts
    .filter((p) => p !== null && p !== undefined && p !== '')
    .map((p) => String(p))
    .join(':');

/**
 * Generate traceable attendance insights from live analytics aggregations.
 * Never fabricates causes or exposes student identities when allowStudentDetails === false.
 */
const generateAttendanceInsights = ({
  overviewSummary = null,
  policy = {},
  monthlyTrend = [],
  weeklyTrend = [],
  batchComparisons = [],
  subjectSummaries = [],
  studentBreakdown = [],
  periodLabel = 'Selected period',
  allowStudentDetails = true,
  isTutorScoped = false,
} = {}) => {
  const insights = [];
  const lowThreshold = Number(policy.lowThreshold || 75);
  const repeatedAbsencesMin = Number(policy.repeatedAbsencesMin || 3);

  // 1. Overall institute / scope threshold check
  if (
    overviewSummary &&
    overviewSummary.markedCount > 0 &&
    overviewSummary.averageAttendancePercentage !== null &&
    overviewSummary.averageAttendancePercentage !== undefined
  ) {
    const pct = overviewSummary.averageAttendancePercentage;
    if (pct < lowThreshold) {
      insights.push({
        id: buildInsightId('overall-below', periodLabel),
        code: 'OVERALL_BELOW_THRESHOLD',
        severity: 'critical',
        scope: isTutorScoped ? 'teacher' : 'institute',
        title: `Overall attendance (${pct}%) is below the ${lowThreshold}% threshold`,
        message: `${overviewSummary.attendedCount} attended of ${overviewSummary.markedCount} marked records during ${periodLabel}.`,
        metric: { attendancePercentage: pct, threshold: lowThreshold, markedCount: overviewSummary.markedCount },
        period: periodLabel,
        entity: null,
      });
    } else {
      insights.push({
        id: buildInsightId('overall-healthy', periodLabel),
        code: 'OVERALL_HEALTHY',
        severity: 'positive',
        scope: isTutorScoped ? 'teacher' : 'institute',
        title: `Overall attendance stands at ${pct}% (target ${lowThreshold}%)`,
        message: `${overviewSummary.conductedSessions || overviewSummary.totalSessions || 0} conducted session(s) recorded across ${overviewSummary.markedCount} marked student entries.`,
        metric: { attendancePercentage: pct, threshold: lowThreshold, markedCount: overviewSummary.markedCount },
        period: periodLabel,
        entity: null,
      });
    }
  }

  // 2. Month-over-month direction insight
  if (monthlyTrend.length >= 2) {
    const latest = monthlyTrend[monthlyTrend.length - 1];
    const previous = monthlyTrend[monthlyTrend.length - 2];
    const cmp = calculateDelta(latest.attendancePercentage, previous.attendancePercentage);
    if (cmp.direction === 'down') {
      insights.push({
        id: buildInsightId('mom-drop', latest.monthKey),
        code: 'MONTHLY_TREND_DECREASED',
        severity: Math.abs(cmp.delta) >= 5 ? 'warning' : 'info',
        scope: 'trend',
        title: `Attendance decreased by ${Math.abs(cmp.delta)} percentage points in ${latest.monthKey}`,
        message: `Moved from ${previous.attendancePercentage}% (${previous.monthKey}) to ${latest.attendancePercentage}% (${latest.monthKey}).`,
        metric: { current: latest.attendancePercentage, previous: previous.attendancePercentage, delta: cmp.delta },
        period: `${previous.monthKey} vs ${latest.monthKey}`,
        entity: null,
      });
    } else if (cmp.direction === 'up') {
      insights.push({
        id: buildInsightId('mom-gain', latest.monthKey),
        code: 'MONTHLY_TREND_IMPROVED',
        severity: 'positive',
        scope: 'trend',
        title: `Attendance improved by +${cmp.delta} percentage points in ${latest.monthKey}`,
        message: `Rose from ${previous.attendancePercentage}% (${previous.monthKey}) to ${latest.attendancePercentage}% (${latest.monthKey}).`,
        metric: { current: latest.attendancePercentage, previous: previous.attendancePercentage, delta: cmp.delta },
        period: `${previous.monthKey} vs ${latest.monthKey}`,
        entity: null,
      });
    }
  }

  // 3. Week-over-week direction insight
  if (weeklyTrend.length >= 2) {
    const latest = weeklyTrend[weeklyTrend.length - 1];
    const previous = weeklyTrend[weeklyTrend.length - 2];
    const cmp = calculateDelta(latest.attendancePercentage, previous.attendancePercentage);
    if (cmp.direction === 'down' || cmp.direction === 'up') {
      insights.push({
        id: buildInsightId('wow', latest.weekKey),
        code: cmp.direction === 'down' ? 'WEEKLY_TREND_DECREASED' : 'WEEKLY_TREND_IMPROVED',
        severity: cmp.direction === 'down' ? 'warning' : 'positive',
        scope: 'trend',
        title:
          cmp.direction === 'down'
            ? `Weekly attendance dipped ${Math.abs(cmp.delta)}% in ${latest.weekKey}`
            : `Weekly attendance improved +${cmp.delta}% in ${latest.weekKey}`,
        message: `Week ${latest.weekKey} recorded ${latest.attendancePercentage}% compared with ${previous.attendancePercentage}% in ${previous.weekKey}.`,
        metric: { current: latest.attendancePercentage, previous: previous.attendancePercentage, delta: cmp.delta },
        period: `${previous.weekKey} vs ${latest.weekKey}`,
        entity: null,
      });
    }
  }

  // 4. Incomplete attendance marking alert
  if (overviewSummary && (overviewSummary.draftSessions > 0 || overviewSummary.unmarkedCount > 0)) {
    insights.push({
      id: buildInsightId('incomplete-marking', periodLabel),
      code: 'INCOMPLETE_MARKING',
      severity: 'warning',
      scope: 'operations',
      title: 'Attendance marking is incomplete for some conducted sessions',
      message: `${overviewSummary.draftSessions || 0} draft session(s) and ${overviewSummary.unmarkedCount || 0} unmarked student record(s) found in ${periodLabel}.`,
      metric: {
        draftSessions: overviewSummary.draftSessions || 0,
        unmarkedCount: overviewSummary.unmarkedCount || 0,
      },
      period: periodLabel,
      entity: null,
    });
  }

  // 5. Batch below-threshold & top improved/performing batch insights
  const scoredBatches = batchComparisons.filter(
    (b) => b.markedCount > 0 && b.averageAttendancePercentage !== null && b.averageAttendancePercentage !== undefined
  );
  const lowBatches = scoredBatches
    .filter((b) => b.averageAttendancePercentage < lowThreshold)
    .sort((a, b) => a.averageAttendancePercentage - b.averageAttendancePercentage)
    .slice(0, 3);

  for (const b of lowBatches) {
    const label = b.batch ? `${b.batch.name} (${b.batch.batchCode})` : b.batchId;
    insights.push({
      id: buildInsightId('batch-low', b.batchId),
      code: 'BATCH_BELOW_THRESHOLD',
      severity: 'warning',
      scope: 'batch',
      title: `Batch ${label} is below threshold at ${b.averageAttendancePercentage}%`,
      message: `${b.absentCount} absent and ${b.markedCount} marked records across ${b.conductedSessions} session(s) in ${periodLabel}.`,
      metric: {
        attendancePercentage: b.averageAttendancePercentage,
        threshold: lowThreshold,
        conductedSessions: b.conductedSessions,
      },
      period: periodLabel,
      entity: { type: 'batch', id: b.batchId, label },
    });
  }

  const improvedBatch = scoredBatches
    .filter((b) => b.trendDirection === 'up' && b.trendDelta !== null && b.trendDelta > 0)
    .sort((a, b) => b.trendDelta - a.trendDelta)[0];
  if (improvedBatch) {
    const label = improvedBatch.batch ? `${improvedBatch.batch.name} (${improvedBatch.batch.batchCode})` : improvedBatch.batchId;
    insights.push({
      id: buildInsightId('batch-improved', improvedBatch.batchId),
      code: 'BATCH_IMPROVED',
      severity: 'positive',
      scope: 'batch',
      title: `Batch ${label} improved by +${improvedBatch.trendDelta}% over prior sessions`,
      message: `Current average attendance is ${improvedBatch.averageAttendancePercentage}% across ${improvedBatch.conductedSessions} conducted session(s).`,
      metric: { attendancePercentage: improvedBatch.averageAttendancePercentage, delta: improvedBatch.trendDelta },
      period: periodLabel,
      entity: { type: 'batch', id: improvedBatch.batchId, label },
    });
  }

  // 6. Subject-level below-threshold alert
  const lowSubject = (subjectSummaries || [])
    .filter((s) => s.markedCount > 0 && s.attendancePercentage !== null && s.attendancePercentage < lowThreshold)
    .sort((a, b) => a.attendancePercentage - b.attendancePercentage)[0];
  if (lowSubject) {
    const label = lowSubject.subject ? `${lowSubject.subject.name} (${lowSubject.subject.subjectCode})` : lowSubject.subjectId;
    insights.push({
      id: buildInsightId('subject-low', lowSubject.subjectId),
      code: 'SUBJECT_BELOW_THRESHOLD',
      severity: 'warning',
      scope: 'subject',
      title: `Subject ${label} recorded ${lowSubject.attendancePercentage}% attendance`,
      message: `${lowSubject.conductedSessions} subject-tagged session(s) measured in ${periodLabel} (target ${lowThreshold}%).`,
      metric: { attendancePercentage: lowSubject.attendancePercentage, threshold: lowThreshold },
      period: periodLabel,
      entity: { type: 'subject', id: lowSubject.subjectId, label },
    });
  }

  // 7. Student repeated absences & below-threshold alerts (only for student-authorized contexts)
  if (allowStudentDetails && Array.isArray(studentBreakdown)) {
    const repeatedStudents = studentBreakdown
      .filter((st) => st.absentCount >= repeatedAbsencesMin)
      .sort((a, b) => b.absentCount - a.absentCount)
      .slice(0, 5);

    for (const st of repeatedStudents) {
      const label = st.student ? `${st.student.fullName} (${st.student.admissionNumber})` : st.studentId;
      insights.push({
        id: buildInsightId('student-absences', st.studentId),
        code: 'STUDENT_REPEATED_ABSENCES',
        severity: st.attendancePercentage !== null && st.attendancePercentage < lowThreshold ? 'critical' : 'warning',
        scope: 'student',
        title: `${label} has ${st.absentCount} recorded absences`,
        message: `Attendance stands at ${st.attendancePercentage !== null ? `${st.attendancePercentage}%` : 'Unmarked'} across ${st.markedCount} marked classes in ${periodLabel}.`,
        metric: {
          absentCount: st.absentCount,
          attendancePercentage: st.attendancePercentage,
          markedCount: st.markedCount,
        },
        period: periodLabel,
        entity: { type: 'student', id: st.studentId, label },
      });
    }
  }

  return insights;
};

module.exports = {
  generateAttendanceInsights,
};
