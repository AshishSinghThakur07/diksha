// server/src/services/analytics/studentQuestionAnalytics.service.js
// MongoDB Pipelines for Question-Type, Difficulty-Level & Topic Strength/Weakness Analytics (Module 34).

const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const QuestionEvaluation = require('../../models/QuestionEvaluation');
const QuizAttempt = require('../../models/QuizAttempt');
const Result = require('../../models/Result');
const { EVALUATION_STATUSES } = AssessmentEvaluation;
const { QUIZ_ATTEMPT_STATUSES } = QuizAttempt;
const { roundMarks } = require('../mcq/mcqContracts');
const accessSvc = require('./studentAnalyticsAccess.service');
const { buildStudentResultBaseMatch } = require('./studentAnalytics.service');

const GRADED_Q_STATUSES = new Set([
  'correct',
  'incorrect',
  'partial',
  'unanswered',
  'evaluated',
  're_evaluated',
  'invalid_response',
]);

const classifyTopicIndicator = ({ questionCount, marksYieldRate }) => {
  if (questionCount < 3 || marksYieldRate === null) return 'insufficient_data';
  if (marksYieldRate >= 75) return 'strength';
  if (marksYieldRate < 50) return 'focus_area';
  return 'steady';
};

const mergeBucket = (map, key, baseMeta, row) => {
  if (!map.has(key)) {
    map.set(key, {
      ...baseMeta,
      questionCount: 0,
      correctCount: 0,
      incorrectCount: 0,
      partialCount: 0,
      unansweredCount: 0,
      awardedMarks: 0,
      maximumMarks: 0,
    });
  }
  const b = map.get(key);
  b.questionCount += 1;
  if (row.status === 'correct' || row.isCorrect) b.correctCount += 1;
  else if (row.status === 'incorrect') b.incorrectCount += 1;
  else if (row.status === 'partial') b.partialCount += 1;
  else if (row.status === 'unanswered') b.unansweredCount += 1;
  b.awardedMarks += Number(row.awardedMarks || 0);
  b.maximumMarks += Number(row.maximumMarks || 0);
};

const formatBuckets = (buckets, extraFn = null) =>
  buckets.map((b) => {
    const accuracyRate = b.questionCount > 0 ? roundMarks((b.correctCount / b.questionCount) * 100, 2) : null;
    const marksYieldRate = b.maximumMarks > 0 ? roundMarks((b.awardedMarks / b.maximumMarks) * 100, 2) : null;
    return {
      ...b,
      awardedMarks: roundMarks(b.awardedMarks, 2),
      maximumMarks: roundMarks(b.maximumMarks, 2),
      accuracyRate,
      marksYieldRate,
      ...(extraFn ? extraFn({ ...b, accuracyRate, marksYieldRate }) : {}),
    };
  });

const resolvePermittedAttemptIds = async ({ instituteId, studentId, isStaff, filters = {} }) => {
  if (!isStaff) {
    const statuses = accessSvc.getAllowedResultStatuses({ isStaff: false });
    const baseMatch = buildStudentResultBaseMatch({ instituteId, studentId, statuses, filters });
    baseMatch.isProvisional = false;
    const published = await Result.find(baseMatch)
      .byTenant(instituteId)
      .select('sourceType attemptId assessmentId quizId subjectBreakdowns')
      .lean();

    const assessAttemptIds = new Set();
    const quizAttemptIds = new Set();
    for (const r of published) {
      if (r.sourceType === 'assessment' && r.attemptId) assessAttemptIds.add(String(r.attemptId));
      else if (r.sourceType === 'quiz' && r.attemptId) quizAttemptIds.add(String(r.attemptId));
      for (const b of r.subjectBreakdowns || []) {
        if (!b.attemptId || b.isPendingEvaluation) continue;
        if (b.sourceType === 'assessment') assessAttemptIds.add(String(b.attemptId));
        else if (b.sourceType === 'quiz') quizAttemptIds.add(String(b.attemptId));
      }
    }
    return {
      assessAttemptIds: [...assessAttemptIds].map(accessSvc.toOid),
      quizAttemptIds: [...quizAttemptIds].map(accessSvc.toOid),
    };
  }

  // Staff: include all finalized/evaluated non-practice attempts matching date range
  const stuOid = accessSvc.toOid(studentId);
  const [evals, quizAtts] = await Promise.all([
    AssessmentEvaluation.find({
      studentId: stuOid,
      evaluationStatus: { $in: [EVALUATION_STATUSES.EVALUATED, EVALUATION_STATUSES.RE_EVALUATED] },
    })
      .byTenant(instituteId)
      .select('attemptId')
      .lean(),
    QuizAttempt.find({
      studentId: stuOid,
      isSelfPractice: false,
      status: { $in: [QUIZ_ATTEMPT_STATUSES.SUBMITTED, QUIZ_ATTEMPT_STATUSES.AUTO_SUBMITTED] },
    })
      .byTenant(instituteId)
      .select('_id')
      .lean(),
  ]);

  return {
    assessAttemptIds: evals.map((e) => e.attemptId).filter(Boolean),
    quizAttemptIds: quizAtts.map((q) => q._id).filter(Boolean),
  };
};

const getQuestionTypeDifficultyAndTopicAnalytics = async ({
  instituteId,
  studentId,
  isStaff = false,
  filters = {},
}) => {
  const { assessAttemptIds, quizAttemptIds } = await resolvePermittedAttemptIds({
    instituteId,
    studentId,
    isStaff,
    filters,
  });

  const qTypeMap = new Map();
  const diffMap = new Map();
  const topicMap = new Map();

  if (assessAttemptIds.length > 0) {
    const subjFilter = filters.subjectId
      ? [{ $match: { 'questionMeta.subjectId': accessSvc.toOid(filters.subjectId) } }]
      : [];

    const qEvalRows = await QuestionEvaluation.aggregate([
      {
        $match: {
          studentId: accessSvc.toOid(studentId),
          attemptId: { $in: assessAttemptIds },
          status: { $in: [...GRADED_Q_STATUSES] },
        },
      },
      {
        $lookup: {
          from: 'questions',
          localField: 'questionId',
          foreignField: '_id',
          as: 'questionMeta',
        },
      },
      { $unwind: { path: '$questionMeta', preserveNullAndEmptyArrays: true } },
      ...subjFilter,
      {
        $project: {
          questionType: 1,
          status: 1,
          isCorrect: 1,
          awardedMarks: 1,
          maximumMarks: 1,
          difficulty: { $ifNull: ['$questionMeta.difficulty', 'unspecified'] },
          topic: { $ifNull: ['$questionMeta.topic', ''] },
          chapterNumber: { $ifNull: ['$questionMeta.chapterNumber', null] },
          subjectId: { $ifNull: ['$questionMeta.subjectId', null] },
        },
      },
    ]).option({ tenantId: instituteId });

    for (const row of qEvalRows) {
      mergeBucket(qTypeMap, row.questionType, { questionType: row.questionType }, row);
      const diffKey = row.difficulty || 'unspecified';
      mergeBucket(diffMap, diffKey, { difficulty: diffKey }, row);
      if (row.topic) {
        const tKey = `${row.subjectId || 'gen'}::${row.topic.toLowerCase()}`;
        mergeBucket(
          topicMap,
          tKey,
          {
            subjectId: row.subjectId ? String(row.subjectId) : null,
            topic: row.topic,
            chapterNumber: row.chapterNumber,
          },
          row
        );
      }
    }
  }

  if (quizAttemptIds.length > 0) {
    const qAttRows = await QuizAttempt.find({ _id: { $in: quizAttemptIds } })
      .byTenant(instituteId)
      .select('questionBreakdown quizId')
      .lean();

    for (const qa of qAttRows) {
      for (const b of qa.questionBreakdown || []) {
        if (!GRADED_Q_STATUSES.has(b.status)) continue;
        mergeBucket(qTypeMap, b.questionType, { questionType: b.questionType }, b);
        if (b.topic) {
          const tKey = `quiz::${b.topic.toLowerCase()}`;
          mergeBucket(
            topicMap,
            tKey,
            { subjectId: null, topic: b.topic, chapterNumber: null },
            b
          );
        }
      }
    }
  }

  const questionTypes = formatBuckets([...qTypeMap.values()]).sort((a, b) => b.questionCount - a.questionCount);
  const difficultyLevels = formatBuckets([...diffMap.values()]);
  const topics = formatBuckets([...topicMap.values()], (row) => ({
    indicator: classifyTopicIndicator({
      questionCount: row.questionCount,
      marksYieldRate: row.marksYieldRate,
    }),
  })).sort((a, b) => (b.marksYieldRate ?? -1) - (a.marksYieldRate ?? -1));

  return {
    questionTypes,
    difficultyLevels,
    topics,
    strengths: topics.filter((t) => t.indicator === 'strength'),
    focusAreas: topics.filter((t) => t.indicator === 'focus_area'),
  };
};

module.exports = {
  getQuestionTypeDifficultyAndTopicAnalytics,
  classifyTopicIndicator,
};
