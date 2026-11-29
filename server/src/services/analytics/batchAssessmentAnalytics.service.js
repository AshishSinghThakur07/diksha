// server/src/services/analytics/batchAssessmentAnalytics.service.js
// Assessment-Wise Participation/Evaluation Breakdown & Subject-Wise Comparison (Module 35 Sprint 6).

const Assessment = require('../../models/Assessment');
const AssessmentAttempt = require('../../models/AssessmentAttempt');
const AssessmentEvaluation = require('../../models/AssessmentEvaluation');
const Quiz = require('../../models/Quiz');
const QuizAttempt = require('../../models/QuizAttempt');
const Result = require('../../models/Result');
const Subject = require('../../models/Subject');
const {
  OFFICIAL_RESULT_STATUSES,
  PROVISIONAL_RESULT_STATUSES,
  toOid,
  round2,
  buildResultScopeMatch,
  buildAssessmentScopeFilter,
  buildQuizScopeFilter,
} = require('./batchAnalyticsAccess.service');

const SUBMITTED_STATUSES = ['submitted', 'auto_submitted'];

const createScoreAccumulator = () => ({
  officialCount: 0,
  provisionalCount: 0,
  sumPct: 0,
  highest: -Infinity,
  lowest: Infinity,
  passCount: 0,
});

const pushOfficialScore = (acc, pct, passed) => {
  const numericPct = Number(pct) || 0;
  acc.officialCount += 1;
  acc.sumPct += numericPct;
  if (numericPct > acc.highest) acc.highest = numericPct;
  if (numericPct < acc.lowest) acc.lowest = numericPct;
  if (passed) acc.passCount += 1;
};

const finalizeScoreAccumulator = (acc) => {
  const count = acc.officialCount;
  const failCount = count - acc.passCount;
  return {
    officialResultCount: count,
    provisionalResultCount: acc.provisionalCount,
    averagePercentage: count > 0 ? round2(acc.sumPct / count) : null,
    highestPercentage: count > 0 ? round2(acc.highest) : null,
    lowestPercentage: count > 0 ? round2(acc.lowest) : null,
    passCount: acc.passCount,
    failCount,
    passRatePercentage: count > 0 ? round2((acc.passCount / count) * 100) : null,
  };
};

const getBatchAssessmentAndSubjectMetrics = async ({ instituteId, batchId, enrolledStudentIds = [], filters = {} }) => {
  const targetStudentCount = enrolledStudentIds.length;
  const enrolledSet = new Set(enrolledStudentIds.map(String));

  const assessmentFilter = buildAssessmentScopeFilter({ batchId, filters });
  const quizFilter = buildQuizScopeFilter({ batchId, filters });
  const resultMatch = buildResultScopeMatch({ batchId, enrolledStudentIds, filters });

  const [assessments, quizzes, allScopedResults] = await Promise.all([
    Assessment.find(assessmentFilter)
      .byTenant(instituteId)
      .populate({ path: 'subjectId', select: '_id name subjectCode', options: { tenantId: instituteId } })
      .select('_id title assessmentType subjectId totalMarks passingMarks status publishedAt createdAt')
      .sort({ publishedAt: -1, createdAt: -1 })
      .lean(),
    filters.assessmentId
      ? Promise.resolve([])
      : Quiz.find(quizFilter)
        .byTenant(instituteId)
        .populate({ path: 'subjectId', select: '_id name subjectCode', options: { tenantId: instituteId } })
        .select('_id title quizType subjectId totalMarks passingMarks status publishedAt createdAt')
        .sort({ publishedAt: -1, createdAt: -1 })
        .lean(),
    Result.find(resultMatch)
      .byTenant(instituteId)
      .select('_id sourceType assessmentId quizId subjectId percentage passed status isProvisional subjectBreakdowns')
      .lean(),
  ]);

  const assessmentIds = assessments.map((a) => toOid(a._id));
  const quizIds = quizzes.map((q) => toOid(q._id));

  const [assessmentAttempts, evaluations, quizAttempts] = await Promise.all([
    assessmentIds.length > 0 && targetStudentCount > 0
      ? AssessmentAttempt.find({
        assessmentId: { $in: assessmentIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
        status: { $in: SUBMITTED_STATUSES },
      })
        .byTenant(instituteId)
        .select('assessmentId studentId')
        .lean()
      : Promise.resolve([]),
    assessmentIds.length > 0 && targetStudentCount > 0
      ? AssessmentEvaluation.find({
        assessmentId: { $in: assessmentIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
      })
        .byTenant(instituteId)
        .select('assessmentId studentId pendingManualCount evaluationStatus')
        .lean()
      : Promise.resolve([]),
    quizIds.length > 0 && targetStudentCount > 0
      ? QuizAttempt.find({
        quizId: { $in: quizIds },
        studentId: { $in: enrolledStudentIds },
        archivedAt: null,
        status: { $in: SUBMITTED_STATUSES },
      })
        .byTenant(instituteId)
        .select('quizId studentId')
        .lean()
      : Promise.resolve([]),
  ]);

  const assessmentSubmittedMap = new Map();
  for (const att of assessmentAttempts) {
    const aid = String(att.assessmentId);
    if (!assessmentSubmittedMap.has(aid)) assessmentSubmittedMap.set(aid, new Set());
    if (enrolledSet.has(String(att.studentId))) {
      assessmentSubmittedMap.get(aid).add(String(att.studentId));
    }
  }

  const assessmentPendingMap = new Map();
  for (const ev of evaluations) {
    if ((ev.pendingManualCount || 0) > 0 || ev.evaluationStatus === 'pending_manual_review') {
      const aid = String(ev.assessmentId);
      assessmentPendingMap.set(aid, (assessmentPendingMap.get(aid) || 0) + 1);
    }
  }

  const quizSubmittedMap = new Map();
  for (const att of quizAttempts) {
    const qid = String(att.quizId);
    if (!quizSubmittedMap.has(qid)) quizSubmittedMap.set(qid, new Set());
    if (enrolledSet.has(String(att.studentId))) {
      quizSubmittedMap.get(qid).add(String(att.studentId));
    }
  }

  const assessmentResultAcc = new Map();
  const quizResultAcc = new Map();
  const subjectStatsMap = new Map();
  const extraSubjectIds = new Set();

  const addSubjectObservation = ({ subjectId, subjectName = '', subjectCode = '', pct, passed }) => {
    const sid = subjectId ? String(subjectId) : 'general';
    if (filters.subjectId && sid !== String(filters.subjectId)) return;
    if (subjectId && !subjectName) extraSubjectIds.add(sid);
    const entry = subjectStatsMap.get(sid) || {
      subjectId: subjectId ? sid : null,
      subjectName: subjectName || '',
      subjectCode: subjectCode || '',
      acc: createScoreAccumulator(),
    };
    if (!entry.subjectName && subjectName) entry.subjectName = subjectName;
    if (!entry.subjectCode && subjectCode) entry.subjectCode = subjectCode;
    pushOfficialScore(entry.acc, pct, passed);
    subjectStatsMap.set(sid, entry);
  };

  for (const resDoc of allScopedResults) {
    const isOfficial = OFFICIAL_RESULT_STATUSES.includes(resDoc.status) && resDoc.isProvisional === false;
    const isProvisional = Boolean(resDoc.isProvisional) || PROVISIONAL_RESULT_STATUSES.includes(resDoc.status);

    if (resDoc.assessmentId) {
      const key = String(resDoc.assessmentId);
      if (!assessmentResultAcc.has(key)) assessmentResultAcc.set(key, createScoreAccumulator());
      const acc = assessmentResultAcc.get(key);
      if (isOfficial) pushOfficialScore(acc, resDoc.percentage, resDoc.passed);
      else if (isProvisional) acc.provisionalCount += 1;
    } else if (resDoc.quizId) {
      const key = String(resDoc.quizId);
      if (!quizResultAcc.has(key)) quizResultAcc.set(key, createScoreAccumulator());
      const acc = quizResultAcc.get(key);
      if (isOfficial) pushOfficialScore(acc, resDoc.percentage, resDoc.passed);
      else if (isProvisional) acc.provisionalCount += 1;
    }

    if (isOfficial) {
      if (Array.isArray(resDoc.subjectBreakdowns) && resDoc.subjectBreakdowns.length > 0) {
        for (const sb of resDoc.subjectBreakdowns) {
          addSubjectObservation({
            subjectId: sb.subjectId,
            subjectName: sb.subjectName || '',
            subjectCode: sb.subjectCode || '',
            pct: sb.percentage,
            passed: sb.passed,
          });
        }
      } else if (resDoc.subjectId) {
        addSubjectObservation({
          subjectId: resDoc.subjectId,
          pct: resDoc.percentage,
          passed: resDoc.passed,
        });
      }
    }
  }

  // Enrich subject metadata from assessments/quizzes and lookup remaining catalog Subject docs
  const subjectCatalogMap = new Map();
  for (const item of [...assessments, ...quizzes]) {
    if (item.subjectId?._id) {
      subjectCatalogMap.set(String(item.subjectId._id), {
        name: item.subjectId.name,
        subjectCode: item.subjectId.subjectCode || '',
      });
    }
  }

  const missingIds = [...extraSubjectIds].filter((sid) => !subjectCatalogMap.has(sid));
  if (missingIds.length > 0) {
    const subjectDocs = await Subject.find({ _id: { $in: missingIds.map(toOid) } })
      .byTenant(instituteId)
      .select('_id name subjectCode')
      .lean();
    for (const s of subjectDocs) {
      subjectCatalogMap.set(String(s._id), { name: s.name, subjectCode: s.subjectCode || '' });
    }
  }

  const formatSubjectRef = (subjDoc) =>
    subjDoc?._id
      ? { subjectId: String(subjDoc._id), name: subjDoc.name, subjectCode: subjDoc.subjectCode || '' }
      : null;

  const assessmentComparison = [
    ...assessments.map((a) => {
      const id = String(a._id);
      const submittedCount = assessmentSubmittedMap.get(id)?.size || 0;
      const metrics = finalizeScoreAccumulator(assessmentResultAcc.get(id) || createScoreAccumulator());
      return {
        itemId: id,
        sourceType: 'assessment',
        title: a.title,
        subType: a.assessmentType,
        status: a.status,
        subject: formatSubjectRef(a.subjectId),
        totalMarks: a.totalMarks,
        passingMarks: a.passingMarks,
        targetStudentCount,
        submittedCount,
        participationRate: targetStudentCount > 0 ? round2((submittedCount / targetStudentCount) * 100) : null,
        pendingManualCount: assessmentPendingMap.get(id) || 0,
        occurredAt: a.publishedAt || a.createdAt,
        ...metrics,
      };
    }),
    ...quizzes.map((q) => {
      const id = String(q._id);
      const submittedCount = quizSubmittedMap.get(id)?.size || 0;
      const metrics = finalizeScoreAccumulator(quizResultAcc.get(id) || createScoreAccumulator());
      return {
        itemId: id,
        sourceType: 'quiz',
        title: q.title,
        subType: q.quizType,
        status: q.status,
        subject: formatSubjectRef(q.subjectId),
        totalMarks: q.totalMarks,
        passingMarks: q.passingMarks,
        targetStudentCount,
        submittedCount,
        participationRate: targetStudentCount > 0 ? round2((submittedCount / targetStudentCount) * 100) : null,
        pendingManualCount: 0,
        occurredAt: q.publishedAt || q.createdAt,
        ...metrics,
      };
    }),
  ].sort((a, b) => new Date(b.occurredAt || 0) - new Date(a.occurredAt || 0));

  const subjectComparison = [...subjectStatsMap.values()]
    .map((entry) => {
      const cat = entry.subjectId ? subjectCatalogMap.get(entry.subjectId) : null;
      return {
        subjectId: entry.subjectId,
        subjectName: entry.subjectName || cat?.name || 'General',
        subjectCode: entry.subjectCode || cat?.subjectCode || '',
        ...finalizeScoreAccumulator(entry.acc),
      };
    })
    .sort((a, b) => (b.averagePercentage ?? -1) - (a.averagePercentage ?? -1));

  return {
    assessmentComparison,
    subjectComparison,
  };
};

module.exports = {
  getBatchAssessmentAndSubjectMetrics,
};
