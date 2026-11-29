// server/src/services/analytics/batchDashboardAnalytics.service.js
// Unified Batch Analytics Orchestrator, Snapshot Caching & Invalidation (Module 35 Sprint 8).

const crypto = require('crypto');
const BatchAnalyticsSnapshot = require('../../models/BatchAnalyticsSnapshot');
const accessSvc = require('./batchAnalyticsAccess.service');
const overviewSvc = require('./batchOverviewAnalytics.service');
const academicSvc = require('./batchAcademicAnalytics.service');
const attendanceSvc = require('./batchAttendanceAnalytics.service');
const assessmentSvc = require('./batchAssessmentAnalytics.service');
const comparisonSvc = require('./batchComparisonAnalytics.service');

const SNAPSHOT_TTL_MS = 5 * 60 * 1000;

const buildCacheScopeKey = (filters) => {
  const canonical = JSON.stringify({
    academicSessionId: filters.academicSessionId || '',
    subjectId: filters.subjectId || '',
    assessmentId: filters.assessmentId || '',
    attendancePeriod: filters.attendancePeriod || 'all',
    dateFromKey: filters.dateFromKey || '',
    dateToKey: filters.dateToKey || '',
    attendanceThreshold: filters.attendanceThreshold,
    supportThreshold: filters.supportThreshold,
    page: filters.page,
    limit: filters.limit,
    sortBy: filters.sortBy,
    sortDir: filters.sortDir,
    search: filters.search || '',
  });
  return crypto.createHash('sha1').update(canonical).digest('hex');
};

const invalidateBatchAnalyticsCache = async ({ instituteId, batchId = null }) => {
  if (!instituteId) return 0;
  const filter = batchId ? { batchId: accessSvc.toOid(batchId) } : {};
  const res = await BatchAnalyticsSnapshot.deleteMany(filter).byTenant(instituteId);
  return res?.deletedCount || 0;
};

const serializeAppliedFilters = (filters) => ({
  academicSessionId: filters.academicSessionId,
  subjectId: filters.subjectId,
  assessmentId: filters.assessmentId,
  attendancePeriod: filters.attendancePeriod,
  dateFrom: filters.dateFromKey,
  dateTo: filters.dateToKey,
  attendanceThreshold: filters.attendanceThreshold,
  supportThreshold: filters.supportThreshold,
  page: filters.page,
  limit: filters.limit,
  sortBy: filters.sortBy,
  sortDir: filters.sortDir,
  search: filters.search,
});

const getBatchDashboardAnalytics = async ({ access, batchId, rawQuery = {} }) => {
  const target = await accessSvc.resolveBatchTarget({ access, requestedBatchId: batchId });
  const { instituteId, batch, enrolledStudentIds } = target;
  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  const scopeKey = buildCacheScopeKey(filters);
  const canUseCache = !rawQuery.refresh;

  if (canUseCache) {
    const cached = await BatchAnalyticsSnapshot.findOne({
      batchId: batch._id,
      scopeKey,
      expiresAt: { $gt: new Date() },
    })
      .byTenant(instituteId)
      .lean();
    if (cached?.payload) {
      return { ...cached.payload, cacheHit: true };
    }
  }

  const [overviewRes, academicRes, attendanceRes, assessmentRes] = await Promise.all([
    overviewSvc.getBatchOverviewMetrics({
      instituteId,
      batch,
      enrolledStudentIds,
      filters,
    }),
    academicSvc.getBatchAcademicMetrics({
      instituteId,
      batchId: batch._id,
      enrolledStudentIds,
      filters,
    }),
    attendanceSvc.getBatchAttendanceMetrics({
      instituteId,
      batchId: batch._id,
      enrolledStudentIds,
      filters,
    }),
    assessmentSvc.getBatchAssessmentAndSubjectMetrics({
      instituteId,
      batchId: batch._id,
      enrolledStudentIds,
      filters,
    }),
  ]);

  const comparisonRes = await comparisonSvc.getBatchStudentComparisonAndInsights({
    instituteId,
    batchId: batch._id,
    enrolledStudentIds,
    filters,
    studentAttendanceMap: attendanceRes.studentAttendanceMap,
    overview: overviewRes.overview,
    academicSummary: academicRes.academicSummary,
    attendanceSummary: attendanceRes.attendanceSummary,
  });

  const payload = {
    batch: overviewRes.batch,
    filters: serializeAppliedFilters(filters),
    overview: overviewRes.overview,
    recentActivity: overviewRes.recentActivity,
    academicSummary: academicRes.academicSummary,
    scoreDistribution: academicRes.scoreDistribution,
    performanceTrend: academicRes.performanceTrend,
    attendanceSummary: attendanceRes.attendanceSummary,
    attendanceTrend: attendanceRes.attendanceTrend,
    assessmentComparison: assessmentRes.assessmentComparison,
    subjectComparison: assessmentRes.subjectComparison,
    studentComparison: comparisonRes.studentComparison,
    topPerformers: comparisonRes.topPerformers,
    supportWatchlist: comparisonRes.supportWatchlist,
    batchInsights: comparisonRes.batchInsights,
    generatedAt: new Date().toISOString(),
  };

  await BatchAnalyticsSnapshot.updateOne(
    { instituteId, batchId: batch._id, scopeKey },
    {
      $set: {
        payload,
        computedAt: new Date(),
        expiresAt: new Date(Date.now() + SNAPSHOT_TTL_MS),
      },
      $setOnInsert: {
        instituteId,
        batchId: batch._id,
        scopeKey,
      },
    },
    { upsert: true }
  );

  return { ...payload, cacheHit: false };
};

const getBatchOverviewSection = async ({ access, batchId, rawQuery = {} }) => {
  const { instituteId, batch, enrolledStudentIds } = await accessSvc.resolveBatchTarget({
    access,
    requestedBatchId: batchId,
  });
  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  return overviewSvc.getBatchOverviewMetrics({ instituteId, batch, enrolledStudentIds, filters });
};

const getBatchAcademicSection = async ({ access, batchId, rawQuery = {} }) => {
  const { instituteId, batch, enrolledStudentIds } = await accessSvc.resolveBatchTarget({
    access,
    requestedBatchId: batchId,
  });
  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  const [academicRes, assessmentRes] = await Promise.all([
    academicSvc.getBatchAcademicMetrics({ instituteId, batchId: batch._id, enrolledStudentIds, filters }),
    assessmentSvc.getBatchAssessmentAndSubjectMetrics({ instituteId, batchId: batch._id, enrolledStudentIds, filters }),
  ]);
  return { ...academicRes, ...assessmentRes };
};

const getBatchAttendanceSection = async ({ access, batchId, rawQuery = {} }) => {
  const { instituteId, batch, enrolledStudentIds } = await accessSvc.resolveBatchTarget({
    access,
    requestedBatchId: batchId,
  });
  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  const res = await attendanceSvc.getBatchAttendanceMetrics({ instituteId, batchId: batch._id, enrolledStudentIds, filters });
  return {
    attendanceSummary: res.attendanceSummary,
    attendanceTrend: res.attendanceTrend,
  };
};

const getBatchComparisonSection = async ({ access, batchId, rawQuery = {} }) => {
  const { instituteId, batch, enrolledStudentIds } = await accessSvc.resolveBatchTarget({
    access,
    requestedBatchId: batchId,
  });
  const filters = accessSvc.normalizeBatchAnalyticsFilters(rawQuery);
  return comparisonSvc.getBatchStudentComparisonAndInsights({
    instituteId,
    batchId: batch._id,
    enrolledStudentIds,
    filters,
  });
};

module.exports = {
  SNAPSHOT_TTL_MS,
  invalidateBatchAnalyticsCache,
  getBatchDashboardAnalytics,
  getBatchOverviewSection,
  getBatchAcademicSection,
  getBatchAttendanceSection,
  getBatchComparisonSection,
};
