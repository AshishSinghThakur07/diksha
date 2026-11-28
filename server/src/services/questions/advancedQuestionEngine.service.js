// server/src/services/questions/advancedQuestionEngine.service.js
// Database-backed polymorphic Question Engine service orchestrating delivery, validation,
// automatic/hybrid/manual evaluation, and immutable snapshot history preservation (Module 28).

const Question = require('../../models/Question');
const QuestionBank = require('../../models/QuestionBank');
const QuestionBankItem = require('../../models/QuestionBankItem');
const QuestionVersion = require('../../models/QuestionVersion');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const accessSvc = require('../questionBankAccess.service');
const questionService = require('../question.service');
const { roundMarks } = require('../mcq/mcqContracts');
const {
  ALL_QUESTION_TYPES,
  EVALUATION_POLICY_VERSION,
  RESPONSE_FORMAT_VERSION,
  getAdapterForType,
  sanitizeQuestionForDelivery,
} = require('./advancedQuestionContracts');
const { applyManualGradeRecord } = require('./textAnswer.engine');

const getQuestionEngineMetadata = () => ({
  questionTypes: ALL_QUESTION_TYPES,
  responseFormatVersion: RESPONSE_FORMAT_VERSION,
  evaluationPolicyVersion: EVALUATION_POLICY_VERSION,
});

const loadAuthorizedSnapshots = async ({ access, questionIds = [], questionBankId = null, versionByQuestionId = {} }) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to access the question engine.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  let targetIds = Array.isArray(questionIds) ? questionIds.map(String) : [];

  if (questionBankId) {
    const bank = await QuestionBank.findOne({ _id: questionBankId }).byTenant(instituteId).lean();
    if (!bank || !accessSvc.canActorReadBank({ access, ctx, bank })) {
      throw AppError.notFound('Question bank not found.');
    }
    const items = await QuestionBankItem.find({ questionBankId: bank._id })
      .byTenant(instituteId)
      .sort({ order: 1, addedAt: 1 })
      .select('questionId')
      .lean();
    const bankQIds = items.map((i) => String(i.questionId));
    targetIds = targetIds.length ? targetIds.filter((id) => bankQIds.includes(id)) : bankQIds;
  }

  targetIds = [...new Set(targetIds)];
  if (targetIds.length === 0) {
    throw AppError.badRequest('No questions selected for question engine execution.', { code: 'EMPTY_QUESTION_SET' });
  }

  const docs = await Question.find({ _id: { $in: targetIds } })
    .select('+answerKey +explanation')
    .byTenant(instituteId);
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  const orderedReadable = [];
  for (const id of targetIds) {
    const doc = byId.get(id);
    if (!doc || !accessSvc.canActorReadQuestion({ access, ctx, question: doc })) {
      throw AppError.notFound(`Question ${id} was not found or is outside your access scope.`);
    }
    orderedReadable.push(doc);
  }

  const hydratedLive = await questionService.hydrateQuestions(instituteId, orderedReadable, access, ctx, {
    includeAnswerKey: true,
  });

  const resolvedSnapshots = [];
  for (const liveDoc of hydratedLive) {
    const qId = String(liveDoc._id);
    const reqVer = versionByQuestionId[qId];
    if (reqVer !== undefined && reqVer !== null && Number(reqVer) !== Number(liveDoc.version)) {
      const verRec = await QuestionVersion.findOne({ questionId: qId, version: Number(reqVer) })
        .select('+snapshot.answerKey +snapshot.explanation')
        .byTenant(instituteId)
        .lean();
      if (!verRec || !verRec.snapshot) {
        throw AppError.notFound(`Version ${reqVer} for question ${qId} was not found.`);
      }
      resolvedSnapshots.push({
        ...liveDoc,
        ...verRec.snapshot,
        _id: qId,
        questionId: qId,
        version: verRec.version,
        capabilities: liveDoc.capabilities,
      });
    } else {
      resolvedSnapshots.push({
        ...liveDoc,
        questionId: qId,
      });
    }
  }

  return { instituteId, ctx, snapshots: resolvedSnapshots };
};

const buildUnifiedDelivery = async ({ access, payload }) => {
  const { snapshots } = await loadAuthorizedSnapshots({
    access,
    questionIds: payload.questionIds || [],
    questionBankId: payload.questionBankId || null,
  });

  const questions = snapshots.map((snap, idx) => ({
    ...sanitizeQuestionForDelivery({ question: snap, seed: payload.seed }),
    displayNumber: idx + 1,
  }));

  return {
    seed: payload.seed,
    responseFormatVersion: RESPONSE_FORMAT_VERSION,
    totalQuestions: questions.length,
    questions,
  };
};

const validateQuestionResponse = async ({ access, payload }) => {
  const versionMap = payload.version ? { [String(payload.questionId)]: payload.version } : {};
  const { snapshots } = await loadAuthorizedSnapshots({
    access,
    questionIds: [payload.questionId],
    versionByQuestionId: versionMap,
  });
  const snap = snapshots[0];
  const adapter = getAdapterForType(snap.questionType);
  const result = adapter.validate(snap, payload.response || {});
  return {
    questionId: snap.questionId,
    questionVersion: snap.version,
    questionType: snap.questionType,
    responseFormatVersion: RESPONSE_FORMAT_VERSION,
    ...result,
  };
};

const evaluateQuestionResponses = async ({ access, payload }) => {
  const questionIds = payload.items.map((i) => String(i.questionId));
  const versionMap = {};
  const responseMap = {};

  for (const item of payload.items) {
    const qId = String(item.questionId);
    if (item.version !== undefined) versionMap[qId] = item.version;
    responseMap[qId] = item.response || {};
  }

  const { ctx, snapshots } = await loadAuthorizedSnapshots({
    access,
    questionIds,
    versionByQuestionId: versionMap,
  });

  const canRevealKey =
    Boolean(payload.includeAnswerKey) &&
    snapshots.every((s) => accessSvc.canActorViewAnswerKey({ access, ctx, question: s }));

  let autoAwardedMarks = 0;
  let totalMaxMarks = 0;
  let pendingManualCount = 0;
  let autoGradedCount = 0;
  let unansweredCount = 0;

  const breakdown = snapshots.map((snap) => {
    const adapter = getAdapterForType(snap.questionType);
    const evalItem = adapter.evaluate(snap, responseMap[snap.questionId], { includeAnswerKey: canRevealKey });
    totalMaxMarks += Number(evalItem.maxMarks ?? snap.marks ?? 0);
    autoAwardedMarks += Number(evalItem.awardedMarks || 0);

    if (evalItem.evaluationStatus === 'unanswered') unansweredCount += 1;
    else if (evalItem.requiresManualReview) pendingManualCount += 1;
    else autoGradedCount += 1;

    return {
      questionId: snap.questionId,
      questionVersion: snap.version,
      evaluationPolicyVersion: EVALUATION_POLICY_VERSION,
      responseFormatVersion: RESPONSE_FORMAT_VERSION,
      marksConfiguration: {
        marks: Number(snap.marks),
        negativeMarks: Number(snap.negativeMarks || 0),
        partialMarkingAllowed: Boolean(snap.partialMarkingAllowed),
      },
      ...evalItem,
    };
  });

  const roundedAuto = roundMarks(autoAwardedMarks, 2);
  const roundedMax = roundMarks(totalMaxMarks, 2);

  return {
    evaluationPolicyVersion: EVALUATION_POLICY_VERSION,
    responseFormatVersion: RESPONSE_FORMAT_VERSION,
    summary: {
      totalQuestions: breakdown.length,
      autoGradedCount,
      pendingManualCount,
      unansweredCount,
      autoAwardedMarks: roundedAuto,
      totalMaxMarks: roundedMax,
      percentageOfTotal: roundedMax > 0 ? roundMarks((roundedAuto / roundedMax) * 100, 2) : 0,
    },
    breakdown,
  };
};

const gradeManualPreview = ({ access, payload }) => {
  accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_UPDATE)) {
    throw AppError.forbidden('Only authorized instructors and admins may record manual evaluations.');
  }
  return applyManualGradeRecord({
    existingEvaluation: payload.evaluationRecord,
    awardedMarks: payload.awardedMarks,
    feedback: payload.feedback || '',
    criterionScores: payload.criterionScores || [],
    reviewerId: access.userId,
  });
};

module.exports = {
  getQuestionEngineMetadata,
  loadAuthorizedSnapshots,
  buildUnifiedDelivery,
  validateQuestionResponse,
  evaluateQuestionResponses,
  gradeManualPreview,
};
