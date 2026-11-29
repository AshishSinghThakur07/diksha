// server/src/services/analytics/studentSubjectAnalytics.service.js
// MongoDB Aggregation for Subject-Wise Performance & Paginated Assessment/Quiz History (Module 34).

const Result = require('../../models/Result');
const { roundMarks } = require('../mcq/mcqContracts');
const accessSvc = require('./studentAnalyticsAccess.service');
const { buildStudentResultBaseMatch } = require('./studentAnalytics.service');

const getSubjectPerformance = async ({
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

  const subjectFilterStage = filters.subjectId
    ? [{ $match: { 'subjectBreakdowns.subjectId': accessSvc.toOid(filters.subjectId) } }]
    : [];

  const rows = await Result.aggregate([
    { $match: baseMatch },
    { $unwind: '$subjectBreakdowns' },
    { $match: { 'subjectBreakdowns.isPendingEvaluation': { $ne: true } } },
    ...subjectFilterStage,
    {
      $group: {
        _id: {
          subjectId: '$subjectBreakdowns.subjectId',
          subjectName: '$subjectBreakdowns.subjectName',
        },
        subjectCode: { $first: '$subjectBreakdowns.subjectCode' },
        entriesCount: { $sum: 1 },
        avgPercentage: { $avg: '$subjectBreakdowns.percentage' },
        highestPercentage: { $max: '$subjectBreakdowns.percentage' },
        lowestPercentage: { $min: '$subjectBreakdowns.percentage' },
        totalObtainedMarks: { $sum: '$subjectBreakdowns.obtainedMarks' },
        totalMaximumMarks: { $sum: '$subjectBreakdowns.maximumMarks' },
        passedCount: { $sum: { $cond: ['$subjectBreakdowns.passed', 1, 0] } },
      },
    },
    { $sort: { avgPercentage: -1, '_id.subjectName': 1 } },
  ]).option({ tenantId: instituteId });

  return rows.map((r) => ({
    subjectId: r._id.subjectId ? String(r._id.subjectId) : null,
    subjectName: r._id.subjectName || 'General',
    subjectCode: r.subjectCode || '',
    entriesCount: r.entriesCount || 0,
    averagePercentage: r.entriesCount > 0 ? roundMarks(r.avgPercentage, 2) : null,
    highestPercentage: r.entriesCount > 0 ? roundMarks(r.highestPercentage, 2) : null,
    lowestPercentage: r.entriesCount > 0 ? roundMarks(r.lowestPercentage, 2) : null,
    totalObtainedMarks: roundMarks(r.totalObtainedMarks || 0, 2),
    totalMaximumMarks: roundMarks(r.totalMaximumMarks || 0, 2),
    marksYieldRate:
      r.totalMaximumMarks > 0 ? roundMarks((r.totalObtainedMarks / r.totalMaximumMarks) * 100, 2) : null,
    passedCount: r.passedCount || 0,
    passRate: r.entriesCount > 0 ? roundMarks((r.passedCount / r.entriesCount) * 100, 2) : null,
  }));
};

const getAssessmentHistory = async ({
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
  if (filters.includeProvisional === false) {
    baseMatch.isProvisional = false;
  }

  const page = Math.max(1, Number(filters.page) || 1);
  const limit = Math.min(50, Math.max(1, Number(filters.limit) || 15));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    Result.find(baseMatch)
      .byTenant(instituteId)
      .select(
        'title sourceType status isProvisional completionState obtainedMarks maximumMarks percentage grade passed rank cohortSize teacherFeedback publishedAt finalizedAt createdAt subjectBreakdowns'
      )
      .sort({ publishedAt: -1, finalizedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Result.countDocuments(baseMatch).byTenant(instituteId),
  ]);

  return {
    items: docs.map((d) => ({
      _id: String(d._id),
      title: d.title,
      sourceType: d.sourceType,
      status: d.status,
      isProvisional: Boolean(d.isProvisional),
      completionState: d.completionState,
      obtainedMarks: d.obtainedMarks,
      maximumMarks: d.maximumMarks,
      percentage: d.percentage,
      grade: d.grade || '',
      passed: Boolean(d.passed),
      rank: d.rank ?? null,
      cohortSize: d.cohortSize || 0,
      teacherFeedback: d.teacherFeedback || '',
      recordedAt: d.publishedAt || d.finalizedAt || d.createdAt,
      subjectCount: Array.isArray(d.subjectBreakdowns) ? d.subjectBreakdowns.length : 0,
    })),
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
};

module.exports = {
  getSubjectPerformance,
  getAssessmentHistory,
};
