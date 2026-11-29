// server/src/services/analytics/batchOverviewAnalytics.service.js
// Batch Overview KPI Aggregation & SuperAdmin Anonymized Platform Summary (Module 35 Sprint 3).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const Batch = require('../../models/Batch');
const Quiz = require('../../models/Quiz');
const QuizAttempt = require('../../models/QuizAttempt');
const Result = require('../../models/Result');
const Student = require('../../models/Student');
const {
  OFFICIAL_RESULT_STATUSES,
  PROVISIONAL_RESULT_STATUSES,
  toOid,
  round2,
  requirePlatformBatchAnalyticsAccess,
  buildResultScopeMatch,
  buildAssessmentScopeFilter,
  buildQuizScopeFilter,
} = require('./batchAnalyticsAccess.service');

const PARTICIPATING_ATTEMPT_STATUSES = ['submitted', 'auto_submitted'];

const getBatchOverviewMetrics = async ({ instituteId, batch, enrolledStudentIds = [], filters = {} }) => {
  const totalEnrolledStudents = enrolledStudentIds.length;
  const resultMatch = buildResultScopeMatch({ batchId: batch._id, enrolledStudentIds, filters });
  const assessmentFilter = buildAssessmentScopeFilter({ batchId: batch._id, filters });
  const quizFilter = buildQuizScopeFilter({ batchId: batch._id, filters });

  const [students, assessments, quizzes, officialResultsSummary, provisionalResultsCount] = await Promise.all([
    totalEnrolledStudents > 0
      ? Student.find({ _id: { $in: enrolledStudentIds }, archivedAt: null })
        .byTenant(instituteId)
        .select('_id status')
        .lean()
      : Promise.resolve([]),
    Assessment.find(assessmentFilter)
      .byTenant(instituteId)
      .select('_id title assessmentType totalMarks status publishedAt createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Quiz.find(quizFilter)
      .byTenant(instituteId)
      .select('_id title quizType totalMarks status publishedAt createdAt')
      .sort({ createdAt: -1 })
      .lean(),
    Result.aggregate([
      {
        $match: {
          ...resultMatch,
          status: { $in: OFFICIAL_RESULT_STATUSES },
          isProvisional: false,
        },
      },
      {
        $group: {
          _id: null,
          resultCount: { $sum: 1 },
          averagePercentage: { $avg: '$percentage' },
          passCount: { $sum: { $cond: ['$passed', 1, 0] } },
          participatingStudents: { $addToSet: '$studentId' },
        },
      },
    ]).option({ tenantId: instituteId }),
    Result.countDocuments({
      ...resultMatch,
      $or: [
        { isProvisional: true },
        { status: { $in: PROVISIONAL_RESULT_STATUSES } },
      ],
    }).byTenant(instituteId),
  ]);

  const activeStudentsCount = students.filter((s) => s.status === 'active').length;
  const assessmentIds = assessments.map((a) => toOid(a._id));
  const quizIds = quizzes.map((q) => toOid(q._id));

  const [pendingEvaluationsCount, submittedAssessmentStudents, submittedQuizStudents, recentResults] = await Promise.all([
    assessmentIds.length > 0 && enrolledStudentIds.length > 0
      ? AssessmentEvaluation.countDocuments({
        assessmentId: { $in: assessmentIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
        $or: [{ pendingManualCount: { $gt: 0 } }, { evaluationStatus: 'pending_manual_review' }],
      }).byTenant(instituteId)
      : Promise.resolve(0),
    assessmentIds.length > 0 && enrolledStudentIds.length > 0
      ? AssessmentAttempt.distinct('studentId', {
        assessmentId: { $in: assessmentIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
        status: { $in: PARTICIPATING_ATTEMPT_STATUSES },
      }).byTenant(instituteId)
      : Promise.resolve([]),
    quizIds.length > 0 && enrolledStudentIds.length > 0
      ? QuizAttempt.distinct('studentId', {
        quizId: { $in: quizIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
        status: { $in: PARTICIPATING_ATTEMPT_STATUSES },
      }).byTenant(instituteId)
      : Promise.resolve([]),
    Result.find({
      ...resultMatch,
      status: { $in: OFFICIAL_RESULT_STATUSES },
      isProvisional: false,
    })
      .byTenant(instituteId)
      .select('_id title percentage passed publishedAt finalizedAt createdAt sourceType')
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(5)
      .lean(),
  ]);

  const officialRow = officialResultsSummary[0] || null;
  const participantSet = new Set([
    ...((officialRow?.participatingStudents || []).map(String)),
    ...(submittedAssessmentStudents.map(String)),
    ...(submittedQuizStudents.map(String)),
  ]);

  // Only count distinct students who actually belong to this batch roster
  const enrolledSet = new Set(enrolledStudentIds.map(String));
  let participatingEnrolledCount = 0;
  for (const sid of participantSet) {
    if (enrolledSet.has(sid)) participatingEnrolledCount += 1;
  }

  const batchCompletionRate = totalEnrolledStudents > 0
    ? round2((participatingEnrolledCount / totalEnrolledStudents) * 100)
    : null;

  const recentActivity = [
    ...assessments.slice(0, 4).map((a) => ({
      activityType: 'assessment',
      referenceId: String(a._id),
      title: a.title,
      status: a.status,
      occurredAt: a.publishedAt || a.createdAt,
    })),
    ...quizzes.slice(0, 3).map((q) => ({
      activityType: 'quiz',
      referenceId: String(q._id),
      title: q.title,
      status: q.status,
      occurredAt: q.publishedAt || q.createdAt,
    })),
    ...recentResults.slice(0, 3).map((r) => ({
      activityType: 'result',
      referenceId: String(r._id),
      title: r.title || `${r.sourceType || 'assessment'} result`,
      status: r.passed ? 'passed' : 'completed',
      percentage: round2(r.percentage),
      occurredAt: r.publishedAt || r.finalizedAt || r.createdAt,
    })),
  ]
    .sort((a, b) => new Date(b.occurredAt || 0) - new Date(a.occurredAt || 0))
    .slice(0, 8);

  const officialResultsCount = officialRow?.resultCount || 0;

  return {
    batch: {
      batchId: String(batch._id),
      name: batch.name,
      batchCode: batch.batchCode,
      status: batch.status,
      capacity: batch.capacity,
      branch: batch.branchId?._id
        ? { branchId: String(batch.branchId._id), name: batch.branchId.name, code: batch.branchId.code }
        : null,
    },
    overview: {
      totalEnrolledStudents,
      activeStudentsCount,
      participatingStudentsCount: participatingEnrolledCount,
      batchCompletionRate,
      assessmentsConductedCount: assessments.length,
      officialQuizzesConductedCount: quizzes.length,
      totalEvaluatedEventsCount: assessments.length + quizzes.length,
      officialResultsCount,
      provisionalResultsCount,
      batchAverageScorePercentage: officialResultsCount > 0 ? round2(officialRow.averagePercentage) : null,
      batchPassRatePercentage: officialResultsCount > 0 ? round2((officialRow.passCount / officialResultsCount) * 100) : null,
      pendingManualEvaluationsCount: pendingEvaluationsCount,
      sufficientData: totalEnrolledStudents > 0 && officialResultsCount > 0,
    },
    recentActivity,
  };
};

/**
 * Super Admin platform-wide aggregate totals only.
 * Explicitly strips all tenant names, institute IDs, batch titles, and student PII.
 */
const getPlatformBatchAnalyticsSummary = async ({ access }) => {
  requirePlatformBatchAnalyticsAccess(access);

  const [batchTotals, resultTotals] = await Promise.all([
    Batch.aggregate([
      { $match: { archivedAt: null } },
      {
        $group: {
          _id: null,
          totalBatches: { $sum: 1 },
          activeBatches: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
          institutes: { $addToSet: '$instituteId' },
          totalEnrolledStudentSlots: { $sum: { $size: { $ifNull: ['$students', []] } } },
        },
      },
    ]).option({ skipTenantScope: true }),
    Result.aggregate([
      {
        $match: {
          archivedAt: null,
          status: { $in: OFFICIAL_RESULT_STATUSES },
          isProvisional: false,
        },
      },
      {
        $group: {
          _id: null,
          totalOfficialResults: { $sum: 1 },
          averageScorePercentage: { $avg: '$percentage' },
          passCount: { $sum: { $cond: ['$passed', 1, 0] } },
        },
      },
    ]).option({ skipTenantScope: true }),
  ]);

  const b = batchTotals[0] || {};
  const r = resultTotals[0] || {};
  const totalOfficialResults = r.totalOfficialResults || 0;

  return {
    scope: 'platform_anonymized',
    totalInstitutesWithBatches: Array.isArray(b.institutes) ? b.institutes.length : 0,
    totalBatches: b.totalBatches || 0,
    activeBatches: b.activeBatches || 0,
    totalEnrolledStudentSlots: b.totalEnrolledStudentSlots || 0,
    totalOfficialResults,
    globalAverageScorePercentage: totalOfficialResults > 0 ? round2(r.averageScorePercentage) : null,
    globalPassRatePercentage: totalOfficialResults > 0 ? round2((r.passCount / totalOfficialResults) * 100) : null,
  };
};

module.exports = {
  getBatchOverviewMetrics,
  getPlatformBatchAnalyticsSummary,
};
