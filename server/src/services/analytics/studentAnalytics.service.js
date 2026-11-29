// server/src/services/analytics/studentAnalytics.service.js
// Core MongoDB Aggregation Pipelines for Student Overview, Provisional Separation, Practice & Completion (Module 34).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const Batch = require('../../models/Batch');
const QuizAttempt = require('../../models/QuizAttempt');
const Result = require('../../models/Result');
const { ATTEMPT_STATUSES } = AssessmentAttempt;
const { QUIZ_ATTEMPT_STATUSES } = QuizAttempt;
const { roundMarks } = require('../mcq/mcqContracts');
const accessSvc = require('./studentAnalyticsAccess.service');

const buildDateRangeMatch = ({ startDate, endDate }, field = 'publishedAt') => {
  if (!startDate && !endDate) return null;
  const range = {};
  if (startDate) range.$gte = new Date(startDate);
  if (endDate) range.$lte = new Date(endDate);
  return { [field]: range };
};

const buildStudentResultBaseMatch = ({ instituteId, studentId, statuses, filters = {} }) => {
  const match = {
    instituteId: accessSvc.toOid(instituteId),
    studentId: accessSvc.toOid(studentId),
    status: { $in: statuses },
  };
  if (filters.subjectId) {
    const subjOid = accessSvc.toOid(filters.subjectId);
    match.$or = [{ subjectId: subjOid }, { 'subjectBreakdowns.subjectId': subjOid }];
  }
  if (filters.sourceType) {
    match.sourceType = filters.sourceType;
  }
  if (filters.startDate || filters.endDate) {
    const range = {};
    if (filters.startDate) range.$gte = new Date(filters.startDate);
    if (filters.endDate) range.$lte = new Date(filters.endDate);
    match.$and = [
      ...(match.$and || []),
      {
        $or: [
          { publishedAt: range },
          { publishedAt: null, finalizedAt: range },
          { publishedAt: null, finalizedAt: null, createdAt: range },
        ],
      },
    ];
  }
  return match;
};

const getStudentPerformanceOverview = async ({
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
  const instOid = accessSvc.toOid(instituteId);
  const stuOid = accessSvc.toOid(studentId);

  const [officialAgg, provisionalAgg, quizPracticeAgg, officialQuizAgg, enrolledBatches] = await Promise.all([
    Result.aggregate([
      { $match: { ...baseMatch, isProvisional: false } },
      {
        $group: {
          _id: null,
          completedResultsCount: { $sum: 1 },
          sumPercentage: { $sum: '$percentage' },
          highestPercentage: { $max: '$percentage' },
          lowestPercentage: { $min: '$percentage' },
          passedCount: { $sum: { $cond: ['$passed', 1, 0] } },
          totalObtainedMarks: { $sum: '$obtainedMarks' },
          totalMaximumMarks: { $sum: '$maximumMarks' },
        },
      },
    ]).option({ tenantId: instituteId }),
    Result.aggregate([
      { $match: { ...baseMatch, isProvisional: true } },
      {
        $group: {
          _id: null,
          provisionalCount: { $sum: 1 },
          sumPercentage: { $sum: '$percentage' },
        },
      },
    ]).option({ tenantId: instituteId }),
    QuizAttempt.aggregate([
      {
        $match: {
          instituteId: instOid,
          studentId: stuOid,
          isSelfPractice: true,
          status: { $in: [QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED] },
          ...(buildDateRangeMatch(filters, 'submittedAt') || {}),
        },
      },
      {
        $group: {
          _id: null,
          practiceAttemptsCount: { $sum: 1 },
          avgPracticePercentage: { $avg: '$scoreSummary.percentage' },
          bestPracticePercentage: { $max: '$scoreSummary.percentage' },
        },
      },
    ]).option({ tenantId: instituteId }),
    QuizAttempt.aggregate([
      {
        $match: {
          instituteId: instOid,
          studentId: stuOid,
          isSelfPractice: false,
          status: { $in: [QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED] },
          ...(buildDateRangeMatch(filters, 'submittedAt') || {}),
        },
      },
      {
        $group: {
          _id: null,
          quizAttemptsCount: { $sum: 1 },
          avgQuizPercentage: { $avg: '$scoreSummary.percentage' },
          bestQuizPercentage: { $max: '$scoreSummary.percentage' },
        },
      },
    ]).option({ tenantId: instituteId }),
    Batch.find({ 'students.studentId': stuOid, archivedAt: null })
      .byTenant(instituteId)
      .select('_id branchId')
      .lean(),
  ]);

  const off = officialAgg[0] || null;
  const officialCount = off?.completedResultsCount || 0;

  const prov = provisionalAgg[0] || null;
  const provisionalCount = prov?.provisionalCount || 0;

  // Completion / Pending assessments metrics (never treated as 0% official scores)
  const batchIds = enrolledBatches.map((b) => b._id);
  const assignedAssessments = await Assessment.find({
    status: { $in: ['published', 'active', 'closed'] },
    $or: [
      { visibility: 'institute_wide' },
      ...(batchIds.length > 0 ? [{ visibility: 'batch_restricted', batchIds: { $in: batchIds } }] : []),
    ],
  })
    .byTenant(instituteId)
    .select('_id')
    .lean();

  const assignedIds = assignedAssessments.map((a) => a._id);
  const studentAttempts =
    assignedIds.length > 0
      ? await AssessmentAttempt.find({
          studentId: stuOid,
          assessmentId: { $in: assignedIds },
        })
          .byTenant(instituteId)
          .select('assessmentId status')
          .lean()
      : [];

  const completedAssessmentSet = new Set();
  const inProgressAssessmentSet = new Set();
  for (const att of studentAttempts) {
    if (att.status === ATTEMPT_STATUSES.SUBMITTED || att.status === ATTEMPT_STATUSES.AUTO_SUBMITTED) {
      completedAssessmentSet.add(String(att.assessmentId));
    } else if (att.status === ATTEMPT_STATUSES.IN_PROGRESS) {
      inProgressAssessmentSet.add(String(att.assessmentId));
    }
  }

  const assignedCount = assignedIds.length;
  const completedAssessmentsCount = completedAssessmentSet.size;
  const pendingAssessmentsCount = Math.max(0, assignedCount - completedAssessmentsCount);
  const inProgressCount = inProgressAssessmentSet.size;

  return {
    officialOverview: {
      completedResultsCount: officialCount,
      averagePercentage: officialCount > 0 ? roundMarks(off.sumPercentage / officialCount, 2) : null,
      aggregateMarksPercentage:
        off && off.totalMaximumMarks > 0
          ? roundMarks((off.totalObtainedMarks / off.totalMaximumMarks) * 100, 2)
          : null,
      highestPercentage: officialCount > 0 ? roundMarks(off.highestPercentage, 2) : null,
      lowestPercentage: officialCount > 0 ? roundMarks(off.lowestPercentage, 2) : null,
      passedCount: off?.passedCount || 0,
      passRate: officialCount > 0 ? roundMarks((off.passedCount / officialCount) * 100, 2) : null,
      totalObtainedMarks: roundMarks(off?.totalObtainedMarks || 0, 2),
      totalMaximumMarks: roundMarks(off?.totalMaximumMarks || 0, 2),
    },
    provisionalOverview: {
      provisionalResultsCount: provisionalCount,
      averagePercentage: provisionalCount > 0 ? roundMarks(prov.sumPercentage / provisionalCount, 2) : null,
    },
    practiceOverview: {
      practiceAttemptsCount: quizPracticeAgg[0]?.practiceAttemptsCount || 0,
      averagePercentage:
        quizPracticeAgg[0]?.practiceAttemptsCount > 0
          ? roundMarks(quizPracticeAgg[0].avgPracticePercentage, 2)
          : null,
      bestPercentage:
        quizPracticeAgg[0]?.practiceAttemptsCount > 0
          ? roundMarks(quizPracticeAgg[0].bestPracticePercentage, 2)
          : null,
    },
    quizOverview: {
      officialQuizAttemptsCount: officialQuizAgg[0]?.quizAttemptsCount || 0,
      averagePercentage:
        officialQuizAgg[0]?.quizAttemptsCount > 0 ? roundMarks(officialQuizAgg[0].avgQuizPercentage, 2) : null,
      bestPercentage:
        officialQuizAgg[0]?.quizAttemptsCount > 0 ? roundMarks(officialQuizAgg[0].bestQuizPercentage, 2) : null,
    },
    completionOverview: {
      assignedAssessmentsCount: assignedCount,
      completedAssessmentsCount,
      pendingAssessmentsCount,
      inProgressAssessmentsCount: inProgressCount,
      completionRate: assignedCount > 0 ? roundMarks((completedAssessmentsCount / assignedCount) * 100, 2) : null,
    },
  };
};

module.exports = {
  buildStudentResultBaseMatch,
  getStudentPerformanceOverview,
};
