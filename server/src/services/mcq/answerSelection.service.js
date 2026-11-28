// server/src/services/mcq/answerSelection.service.js
// Server-side response-state tracking, selection normalization, flag/clear transitions & navigation summary (Module 27).

const { MCQ_RESPONSE_STATUSES } = require('./mcqContracts');
const { validateMcqSelection } = require('./mcqValidation.service');

const deriveResponseStatus = ({ visited = false, selectedOptionIds = [], flaggedForReview = false } = {}) => {
  const hasAnswer = Array.isArray(selectedOptionIds) && selectedOptionIds.length > 0;
  if (hasAnswer && flaggedForReview) return MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED;
  if (hasAnswer) return MCQ_RESPONSE_STATUSES.ANSWERED;
  if (flaggedForReview) return MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW;
  if (visited) return MCQ_RESPONSE_STATUSES.UNANSWERED;
  return MCQ_RESPONSE_STATUSES.NOT_VISITED;
};

const createInitialSelectionState = (questionIds = []) => {
  const stateMap = new Map();
  for (const rawId of questionIds) {
    const qId = String(rawId);
    stateMap.set(qId, {
      questionId: qId,
      visited: false,
      selectedOptionIds: [],
      flaggedForReview: false,
      status: MCQ_RESPONSE_STATUSES.NOT_VISITED,
      updatedAt: null,
    });
  }
  return stateMap;
};

const markQuestionVisited = (stateMap, questionId) => {
  const qId = String(questionId);
  const prev = stateMap.get(qId) || {
    questionId: qId,
    visited: false,
    selectedOptionIds: [],
    flaggedForReview: false,
    status: MCQ_RESPONSE_STATUSES.NOT_VISITED,
    updatedAt: null,
  };
  const next = {
    ...prev,
    visited: true,
    status: deriveResponseStatus({ ...prev, visited: true }),
    updatedAt: new Date().toISOString(),
  };
  stateMap.set(qId, next);
  return next;
};

const applySelectionUpdate = (stateMap, { snapshot, selectedOptionIds, flaggedForReview, optionAliasMap = null }) => {
  const validated = validateMcqSelection({ snapshot, selectedOptionIds, optionAliasMap });
  const qId = validated.questionId;
  const prev = stateMap.get(qId) || {
    questionId: qId,
    visited: false,
    selectedOptionIds: [],
    flaggedForReview: false,
  };
  const nextFlag = flaggedForReview !== undefined ? Boolean(flaggedForReview) : Boolean(prev.flaggedForReview);

  const next = {
    questionId: qId,
    visited: true,
    selectedOptionIds: validated.normalizedOptionIds,
    flaggedForReview: nextFlag,
    status: deriveResponseStatus({
      visited: true,
      selectedOptionIds: validated.normalizedOptionIds,
      flaggedForReview: nextFlag,
    }),
    updatedAt: new Date().toISOString(),
  };

  stateMap.set(qId, next);
  return next;
};

const clearSelectionResponse = (stateMap, questionId) => {
  const qId = String(questionId);
  const prev = stateMap.get(qId) || { questionId: qId, flaggedForReview: false };
  const next = {
    questionId: qId,
    visited: true,
    selectedOptionIds: [],
    flaggedForReview: Boolean(prev.flaggedForReview),
    status: deriveResponseStatus({
      visited: true,
      selectedOptionIds: [],
      flaggedForReview: Boolean(prev.flaggedForReview),
    }),
    updatedAt: new Date().toISOString(),
  };
  stateMap.set(qId, next);
  return next;
};

const toggleFlagForReview = (stateMap, questionId, explicitFlag = undefined) => {
  const qId = String(questionId);
  const prev = stateMap.get(qId) || { questionId: qId, selectedOptionIds: [], flaggedForReview: false };
  const nextFlag = explicitFlag !== undefined ? Boolean(explicitFlag) : !prev.flaggedForReview;
  const next = {
    questionId: qId,
    visited: true,
    selectedOptionIds: Array.isArray(prev.selectedOptionIds) ? [...prev.selectedOptionIds] : [],
    flaggedForReview: nextFlag,
    status: deriveResponseStatus({
      visited: true,
      selectedOptionIds: prev.selectedOptionIds,
      flaggedForReview: nextFlag,
    }),
    updatedAt: new Date().toISOString(),
  };
  stateMap.set(qId, next);
  return next;
};

const summarizeNavigationState = (orderedQuestionIds = [], stateMap = new Map()) => {
  const counts = {
    total: orderedQuestionIds.length,
    notVisited: 0,
    unanswered: 0,
    answered: 0,
    markedForReview: 0,
    answeredAndMarked: 0,
  };

  const palette = orderedQuestionIds.map((rawId, idx) => {
    const qId = String(rawId);
    const entry = stateMap.get(qId) || {
      questionId: qId,
      visited: false,
      selectedOptionIds: [],
      flaggedForReview: false,
      status: MCQ_RESPONSE_STATUSES.NOT_VISITED,
    };

    if (entry.status === MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED) counts.answeredAndMarked += 1;
    else if (entry.status === MCQ_RESPONSE_STATUSES.ANSWERED) counts.answered += 1;
    else if (entry.status === MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW) counts.markedForReview += 1;
    else if (entry.status === MCQ_RESPONSE_STATUSES.UNANSWERED) counts.unanswered += 1;
    else counts.notVisited += 1;

    return {
      index: idx,
      number: idx + 1,
      questionId: qId,
      status: entry.status,
      flaggedForReview: Boolean(entry.flaggedForReview),
      selectedCount: Array.isArray(entry.selectedOptionIds) ? entry.selectedOptionIds.length : 0,
    };
  });

  return { counts, palette };
};

module.exports = {
  deriveResponseStatus,
  createInitialSelectionState,
  markQuestionVisited,
  applySelectionUpdate,
  clearSelectionResponse,
  toggleFlagForReview,
  summarizeNavigationState,
};
