// server/src/services/results/resultExport.service.js
// Scoped, Formula-Injection-Safe Export Service for Authorized Staff Roles (Module 33).

const Result = require('../../models/Result');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const resultAccess = require('./resultAccess.service');
const { hydrateResultRows } = require('./resultQuery.service');

const MAX_EXPORT_ROWS = 2000;

const neutralizeFormulaCell = (raw) => {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
};

const exportScopedResults = async ({ access, query = {} }) => {
  if (!roleHasPermission(access.role, PERMISSIONS.RESULT_EXPORT) || !resultAccess.STAFF_ROLES.has(access.role)) {
    throw AppError.forbidden('You do not have permission to export result reports.');
  }
  const instituteId = resultAccess.requireInstituteScope(access);
  const ctx = await resultAccess.resolveAttemptViewerContext(access);
  const scopeFilter = resultAccess.buildStaffScopeFilter({ access, ctx });

  const filter = { ...scopeFilter };
  if (query.sourceType) filter.sourceType = query.sourceType;
  if (query.status) filter.status = query.status;
  if (query.assessmentId) filter.assessmentId = query.assessmentId;
  if (query.quizId) filter.quizId = query.quizId;
  if (query.batchId) filter.batchId = query.batchId;
  if (query.subjectId) filter.subjectId = query.subjectId;

  const docs = await Result.find(filter)
    .byTenant(instituteId)
    .sort({ rank: 1, obtainedMarks: -1, updatedAt: -1 })
    .limit(MAX_EXPORT_ROWS)
    .lean();

  const rows = await hydrateResultRows({ instituteId, docs });
  const format = query.format === 'json' ? 'json' : 'csv';

  if (format === 'json') {
    const cleanRows = rows.map((r) => ({
      resultId: String(r._id),
      title: r.title,
      sourceType: r.sourceType,
      status: r.status,
      isProvisional: Boolean(r.isProvisional),
      studentName: r.student?.fullName || '',
      admissionNumber: r.student?.admissionNumber || '',
      batchCode: r.batch?.batchCode || '',
      obtainedMarks: r.obtainedMarks,
      maximumMarks: r.maximumMarks,
      percentage: r.percentage,
      grade: r.grade || '',
      passed: Boolean(r.passed),
      rank: r.rank ?? null,
      teacherFeedback: r.teacherFeedback || '',
      publishedAt: r.publishedAt || null,
    }));
    return {
      format: 'json',
      contentType: 'application/json; charset=utf-8',
      filename: 'diksha-results-export.json',
      body: JSON.stringify({ count: cleanRows.length, items: cleanRows }, null, 2),
    };
  }

  const headers = [
    'Result ID',
    'Student Name',
    'Admission Number',
    'Batch',
    'Title',
    'Source Type',
    'Status',
    'Provisional',
    'Obtained Marks',
    'Maximum Marks',
    'Percentage',
    'Grade',
    'Outcome',
    'Rank',
    'Teacher Feedback',
  ];

  const csvLines = [headers.map(neutralizeFormulaCell).join(',')];
  for (const r of rows) {
    csvLines.push(
      [
        String(r._id),
        r.student?.fullName || '',
        r.student?.admissionNumber || '',
        r.batch?.name || '',
        r.title || '',
        r.sourceType || '',
        r.status || '',
        r.isProvisional ? 'Yes' : 'No',
        r.obtainedMarks ?? 0,
        r.maximumMarks ?? 0,
        r.percentage ?? 0,
        r.grade || '',
        r.passed ? 'Pass' : 'Fail',
        r.rank ?? '',
        r.teacherFeedback || '',
      ]
        .map(neutralizeFormulaCell)
        .join(',')
    );
  }

  return {
    format: 'csv',
    contentType: 'text/csv; charset=utf-8',
    filename: 'diksha-results-export.csv',
    body: csvLines.join('\n'),
  };
};

module.exports = {
  neutralizeFormulaCell,
  exportScopedResults,
};
