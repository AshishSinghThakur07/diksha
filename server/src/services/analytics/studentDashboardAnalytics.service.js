// server/src/services/analytics/studentDashboardAnalytics.service.js
// Unified Student Analytics Orchestrator + TTL Snapshot Caching & Invalidation (Module 34).

const crypto = require('crypto');
const StudentAnalyticsSnapshot = require('../../models/StudentAnalyticsSnapshot');
const accessSvc = require('./studentAnalyticsAccess.service');
const overviewSvc = require('./studentAnalytics.service');
const subjectSvc = require('./studentSubjectAnalytics.service');
const trendSvc = require('./studentTrendAnalytics.service');
const questionSvc = require('./studentQuestionAnalytics.service');

const SNAPSHOT_TTL_MS = 10 * 60 * 1000;

const buildCacheScopeKey = ({ viewerTier, canViewAttendance, filters = {} }) => {
  const canonical = JSON.stringify({
    viewerTier,
    canViewAttendance: Boolean(canViewAttendance),
    subjectId: filters.subjectId || '',
    sourceType: filters.sourceType || '',
    startDate: filters.startDate || '',
    endDate: filters.endDate || '',
    includeUnpublishedFinalized: filters.includeUnpublishedFinalized !== false,
    includeProvisional: filters.includeProvisional !== false,
    page: filters.page || 1,
    limit: filters.limit || 15,
  });
  return crypto.createHash('sha1').update(canonical).digest('hex');
};

const invalidateStudentAnalyticsCache = async ({ instituteId, studentId = null }) => {
  if (!instituteId) return 0;
  const filter = studentId ? { studentId } : {};
  const res = await StudentAnalyticsSnapshot.deleteMany(filter).byTenant(instituteId);
  return res?.deletedCount || 0;
};

const getStudentDashboardAnalytics = async ({
  access,
  mode,
  requestedStudentId = null,
  filters = {},
}) => {
  const target = await accessSvc.resolveAnalyticsTarget({ access, mode, requestedStudentId });
  const { instituteId, student, viewerTier, isStaff } = target;

  const canUseCache = !filters.refresh;
  const scopeKey = buildCacheScopeKey({
    viewerTier,
    canViewAttendance: Boolean(access.role),
    filters,
  });

  if (canUseCache) {
    const cached = await StudentAnalyticsSnapshot.findOne({
      studentId: student._id,
      scopeKey,
      expiresAt: { $gt: new Date() },
    })
      .byTenant(instituteId)
      .lean();
    if (cached?.payload) {
      return { ...cached.payload, cacheHit: true };
    }
  }

  const [overview, subjects, trends, questionAnalytics, history] = await Promise.all([
    overviewSvc.getStudentPerformanceOverview({
      instituteId,
      studentId: student._id,
      isStaff,
      filters,
    }),
    subjectSvc.getSubjectPerformance({
      instituteId,
      studentId: student._id,
      isStaff,
      filters,
    }),
    trendSvc.getScoreTrendsAndProgress({
      access,
      instituteId,
      studentId: student._id,
      isStaff,
      filters,
    }),
    questionSvc.getQuestionTypeDifficultyAndTopicAnalytics({
      instituteId,
      studentId: student._id,
      isStaff,
      filters,
    }),
    subjectSvc.getAssessmentHistory({
      instituteId,
      studentId: student._id,
      isStaff,
      filters,
    }),
  ]);

  const payload = {
    student: {
      _id: String(student._id),
      branchId: student.branchId ? String(student.branchId) : null,
      fullName: `${student.firstName || ''} ${student.lastName || ''}`.trim(),
      admissionNumber: student.admissionNumber || '',
      rollNumber: student.rollNumber || '',
    },
    viewerTier,
    overview,
    subjects,
    trends,
    questionAnalytics,
    history,
    computedAt: new Date().toISOString(),
  };

  // Persist snapshot cleanly (upsert) for subsequent fast reads
  await StudentAnalyticsSnapshot.findOneAndUpdate(
    { studentId: student._id, scopeKey },
    {
      $set: {
        instituteId,
        studentId: student._id,
        scopeKey,
        payload,
        computedAt: new Date(),
        expiresAt: new Date(Date.now() + SNAPSHOT_TTL_MS),
      },
    },
    { upsert: true, new: true }
  ).byTenant(instituteId);

  return { ...payload, cacheHit: false };
};

module.exports = {
  getStudentDashboardAnalytics,
  invalidateStudentAnalyticsCache,
  buildCacheScopeKey,
};
