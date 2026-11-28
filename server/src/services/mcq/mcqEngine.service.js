// server/src/services/mcq/mcqEngine.service.js
// Integrates Module 27 MCQ Engine directly with Module 26 Question, QuestionVersion & QuestionBank models.

const Question = require('../../models/Question');
const QuestionBank = require('../../models/QuestionBank');
const QuestionBankItem = require('../../models/QuestionBankItem');
const QuestionVersion = require('../../models/QuestionVersion');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const accessSvc = require('../questionBankAccess.service');
const questionService = require('../question.service');
const {
  MCQ_QUESTION_TYPES,
  MCQ_TYPE_SET,
  MCQ_RESPONSE_STATUSES,
  PARTIAL_MARKING_MODES,
  UNANSWERED_POLICIES,
  PARTIAL_WRONG_PENALTY_MODES,
  MCQ_POLICY_DEFAULTS,
  createMcqQuestionSnapshot,
} = require('./mcqContracts');
const { buildRandomizedDeliverySet } = require('./mcqRandomization.service');
const { applySelectionUpdate, createInitialSelectionState } = require('./answerSelection.service');
const { evaluateMcqBatch } = require('./objectiveEvaluation.service');

const getEnginePolicies = () => ({
  questionTypes: MCQ_QUESTION_TYPES,
  responseStatuses: MCQ_RESPONSE_STATUSES,
  partialMarkingModes: Object.values(PARTIAL_MARKING_MODES),
  unansweredPolicies: Object.values(UNANSWERED_POLICIES),
  partialWrongPenaltyModes: Object.values(PARTIAL_WRONG_PENALTY_MODES),
  defaults: MCQ_POLICY_DEFAULTS,
});

const loadAuthorizedMcqSnapshots = async ({
  access,
  questionIds = [],
  questionBankId = null,
  versionByQuestionId = {},
}) => {
  const instituteId = accessSvc.requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.QUESTION_READ)) {
    throw AppError.forbidden('Your role does not have permission to access the MCQ engine.');
  }

  const ctx = await accessSvc.resolveQuestionBankActorContext(access);
  let targetQuestionIds = Array.isArray(questionIds) ? questionIds.map(String) : [];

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
    targetQuestionIds = targetQuestionIds.length
      ? targetQuestionIds.filter((id) => bankQIds.includes(id))
      : bankQIds;
  }

  targetQuestionIds = [...new Set(targetQuestionIds)];
  if (targetQuestionIds.length === 0) {
    throw AppError.badRequest('No questions matched for MCQ delivery.', { code: 'EMPTY_MCQ_SET' });
  }

  const rawDocs = await Question.find({ _id: { $in: targetQuestionIds } })
    .select('+answerKey +explanation')
    .byTenant(instituteId);

  const docById = new Map(rawDocs.map((d) => [String(d._id), d]));
  const readableDocs = [];

  for (const id of targetQuestionIds) {
    const doc = docById.get(id);
    if (!doc || !accessSvc.canActorReadQuestion({ access, ctx, question: doc })) {
      throw AppError.notFound(`Question ${id} was not found or is outside your access scope.`);
    }
    if (!MCQ_TYPE_SET.has(doc.questionType)) {
      if (!questionBankId) {
        throw AppError.badRequest(`Question "${doc._id}" of type "${doc.questionType}" is not supported by the MCQ engine.`, {
          code: 'UNSUPPORTED_MCQ_TYPE',
        });
      }
      continue;
    }
    readableDocs.push(doc);
  }

  if (readableDocs.length === 0) {
    throw AppError.badRequest('This collection contains no MCQ-compatible questions.', { code: 'EMPTY_MCQ_SET' });
  }

  const hydratedDocs = await questionService.hydrateQuestions(instituteId, readableDocs, access, ctx, {
    includeAnswerKey: true,
  });

  const snapshots = [];
  for (const hDoc of hydratedDocs) {
    const qId = String(hDoc._id);
    const requestedVersion = versionByQuestionId[qId];
    let versionRecord = null;
    if (requestedVersion !== undefined && requestedVersion !== null && Number(requestedVersion) !== Number(hDoc.version)) {
      versionRecord = await QuestionVersion.findOne({ questionId: qId, version: Number(requestedVersion) })
        .select('+snapshot.answerKey +snapshot.explanation')
        .byTenant(instituteId)
        .lean();
      if (!versionRecord) {
        throw AppError.notFound(`Version ${requestedVersion} for question ${qId} was not found.`);
      }
    }
    snapshots.push(createMcqQuestionSnapshot(hDoc, { versionRecord }));
  }

  return { instituteId, ctx, hydratedDocs, snapshots };
};

const buildDeliveryPreview = async ({ access, payload }) => {
  const { snapshots } = await loadAuthorizedMcqSnapshots({
    access,
    questionIds: payload.questionIds || [],
    questionBankId: payload.questionBankId || null,
  });

  const delivery = buildRandomizedDeliverySet({
    snapshots,
    seed: payload.seed,
    shuffleQuestions: payload.shuffleQuestions,
    shuffleOptions: payload.shuffleOptions,
    forceShuffleTrueFalse: payload.forceShuffleTrueFalse,
    maskOptionIds: payload.maskOptionIds,
  });

  return {
    seed: delivery.seed,
    shuffleQuestions: Boolean(payload.shuffleQuestions),
    shuffleOptions: Boolean(payload.shuffleOptions),
    maskOptionIds: Boolean(payload.maskOptionIds),
    totalQuestions: delivery.questions.length,
    questions: delivery.questions,
  };
};

const validateCandidateResponse = async ({ access, payload }) => {
  const versionMap = payload.version ? { [String(payload.questionId)]: payload.version } : {};
  const { snapshots } = await loadAuthorizedMcqSnapshots({
    access,
    questionIds: [payload.questionId],
    versionByQuestionId: versionMap,
  });

  const snapshot = snapshots[0];
  let optionAliasMap = null;
  if (payload.maskOptionIds || payload.shuffleOptions) {
    const delivery = buildRandomizedDeliverySet({
      snapshots: [snapshot],
      seed: payload.seed || 'diksha-mcq-preview',
      shuffleOptions: payload.shuffleOptions,
      forceShuffleTrueFalse: payload.forceShuffleTrueFalse,
      maskOptionIds: payload.maskOptionIds,
    });
    optionAliasMap = delivery.optionAliasByQuestionId[snapshot.questionId];
  }

  const stateMap = createInitialSelectionState([snapshot.questionId]);
  const updated = applySelectionUpdate(stateMap, {
    snapshot,
    selectedOptionIds: payload.selectedOptionIds,
    flaggedForReview: payload.flaggedForReview,
    optionAliasMap,
  });

  return updated;
};

const evaluatePreviewSubmission = async ({ access, payload }) => {
  const questionIds = payload.items.map((item) => String(item.questionId));
  const versionMap = {};
  const responsesByQuestionId = {};

  for (const item of payload.items) {
    const qId = String(item.questionId);
    if (item.version !== undefined) versionMap[qId] = item.version;
    responsesByQuestionId[qId] = item.selectedOptionIds || [];
  }

  const { ctx, hydratedDocs, snapshots } = await loadAuthorizedMcqSnapshots({
    access,
    questionIds,
    versionByQuestionId: versionMap,
  });

  let optionAliasByQuestionId = {};
  if (payload.maskOptionIds || payload.shuffleOptions || payload.shuffleQuestions) {
    const delivery = buildRandomizedDeliverySet({
      snapshots,
      seed: payload.seed,
      shuffleQuestions: payload.shuffleQuestions,
      shuffleOptions: payload.shuffleOptions,
      forceShuffleTrueFalse: payload.forceShuffleTrueFalse,
      maskOptionIds: payload.maskOptionIds,
    });
    optionAliasByQuestionId = delivery.optionAliasByQuestionId;
  }

  const allAllowedKey =
    Boolean(payload.includeAnswerKey) &&
    hydratedDocs.every((doc) => accessSvc.canActorViewAnswerKey({ access, ctx, question: doc }));

  const evaluation = evaluateMcqBatch({
    snapshots,
    responsesByQuestionId,
    optionAliasByQuestionId,
    policyOverride: payload.policy || null,
    includeAnswerKey: allAllowedKey,
  });

  return evaluation;
};

module.exports = {
  getEnginePolicies,
  loadAuthorizedMcqSnapshots,
  buildDeliveryPreview,
  validateCandidateResponse,
  evaluatePreviewSubmission,
};
