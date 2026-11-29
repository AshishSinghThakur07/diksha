// server/src/services/analytics/batchExport.service.js
// Authorized, Formula-Injection-Safe CSV & JSON Export for Batch Analytics (Module 35 Sprint 9).

const accessSvc = require('./batchAnalyticsAccess.service');
const dashboardSvc = require('./batchDashboardAnalytics.service');
const comparisonSvc = require('./batchComparisonAnalytics.service');

const MAX_EXPORT_STUDENTS = 500;

const neutralizeFormulaCell = (raw) => {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

const toCsv = (headers, rows) => {
  const lines = [headers.map(neutralizeFormulaCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(neutralizeFormulaCell).join(','));
  }
  return lines.join('\n');
};

const formatExportTimestamp = () => new Date().toISOString().slice(0, 10);

const exportBatchAnalytics = async ({ access, batchId, rawQuery = {} }) => {
  const target = await accessSvc.resolveBatchTarget({
    access,
    requestedBatchId: batchId,
    requireExport: true,
  });

  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  const dashboard = await dashboardSvc.getBatchDashboardAnalytics({
    access,
    batchId,
    rawQuery: { ...rawQuery, page: 1, limit: 50, refresh: true },
  });

  // Load up to MAX_EXPORT_STUDENTS enrolled comparison rows safely without changing snapshot pagination rules
  let allStudentRows = dashboard.studentComparison?.items || [];
  const totalItems = dashboard.studentComparison?.pagination?.totalItems || 0;
  if (totalItems > allStudentRows.length) {
    const extended = await comparisonSvc.getBatchStudentComparisonAndInsights({
      instituteId: target.instituteId,
      batchId: target.batch._id,
      enrolledStudentIds: target.enrolledStudentIds.slice(0, MAX_EXPORT_STUDENTS),
      filters: { ...filters, page: 1, limit: MAX_EXPORT_STUDENTS },
      overview: dashboard.overview,
      academicSummary: dashboard.academicSummary,
      attendanceSummary: dashboard.attendanceSummary,
    });
    allStudentRows = extended.studentComparison?.items || allStudentRows;
  }

  const format = rawQuery.format === 'json' ? 'json' : 'csv';
  const safeBatchCode = String(dashboard.batch?.batchCode || batchId).replace(/[^a-zA-Z0-9_-]/g, '_');

  if (format === 'json') {
    const payload = {
      exportVersion: '1.0',
      exportedAt: new Date().toISOString(),
      batch: dashboard.batch,
      filters: dashboard.filters,
      overview: dashboard.overview,
      academicSummary: dashboard.academicSummary,
      attendanceSummary: dashboard.attendanceSummary,
      scoreDistribution: dashboard.scoreDistribution,
      assessmentComparison: dashboard.assessmentComparison,
      subjectComparison: dashboard.subjectComparison,
      students: allStudentRows,
      batchInsights: dashboard.batchInsights,
    };
    return {
      format: 'json',
      contentType: 'application/json; charset=utf-8',
      filename: `batch-analytics-${safeBatchCode}-${formatExportTimestamp()}.json`,
      body: JSON.stringify(payload, null, 2),
    };
  }

  const headers = [
    'Batch Code',
    'Batch Name',
    'Student Name',
    'Admission Number',
    'Roll Number',
    'Status',
    'Evaluated Count',
    'Official Average %',
    'Highest %',
    'Pass Rate %',
    'Attendance %',
    'Marked Sessions',
    'Top Performer',
    'Indicators',
  ];

  const rows = allStudentRows.map((stu) => [
    dashboard.batch?.batchCode || '',
    dashboard.batch?.name || '',
    stu.studentName || '',
    stu.admissionNumber || '',
    stu.rollNumber || '',
    stu.status || '',
    stu.completedCount ?? 0,
    stu.averagePercentage === null || stu.averagePercentage === undefined ? '' : stu.averagePercentage,
    stu.highestPercentage === null || stu.highestPercentage === undefined ? '' : stu.highestPercentage,
    stu.passRatePercentage === null || stu.passRatePercentage === undefined ? '' : stu.passRatePercentage,
    stu.attendancePercentage === null || stu.attendancePercentage === undefined ? '' : stu.attendancePercentage,
    stu.markedSessions ?? 0,
    stu.isTopPerformer ? 'Yes' : 'No',
    Array.isArray(stu.flags) ? stu.flags.join('; ') : '',
  ]);

  return {
    format: 'csv',
    contentType: 'text/csv; charset=utf-8',
    filename: `batch-analytics-${safeBatchCode}-${formatExportTimestamp()}.csv`,
    body: toCsv(headers, rows),
  };
};

module.exports = {
  neutralizeFormulaCell,
  exportBatchAnalytics,
};
