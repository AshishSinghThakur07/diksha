// server/src/services/mcq/mcqValidation.service.js
// Server-side authoritative validation & canonical normalization for MCQ responses (Module 27).

const AppError = require('../../utils/AppError');
const { MCQ_TYPE_SET } = require('./mcqContracts');

const normalizeRawSelectionArray = (rawSelection) => {
  if (rawSelection === null || rawSelection === undefined) return [];
  if (!Array.isArray(rawSelection)) {
    throw AppError.badRequest('Selected options must be provided as an array of option IDs.', {
      code: 'INVALID_SELECTION_FORMAT',
    });
  }
  const cleaned = [];
  for (const item of rawSelection) {
    if (typeof item !== 'string' || !item.trim()) {
      throw AppError.badRequest('Each selected option ID must be a non-empty string.', {
        code: 'INVALID_OPTION_ID',
      });
    }
    cleaned.push(item.trim());
  }
  return cleaned;
};

const assertUniqueAndKnownOptions = (snapshot, optionIds) => {
  const validOptionMap = new Map((snapshot.options || []).map((o) => [String(o.optionId), o]));
  const seen = new Set();

  for (const id of optionIds) {
    if (seen.has(id)) {
      throw AppError.badRequest(`Duplicate option selection detected ("${id}").`, {
        code: 'DUPLICATE_OPTION_SELECTION',
      });
    }
    seen.add(id);

    if (!validOptionMap.has(id)) {
      throw AppError.badRequest(`Option "${id}" does not exist on question ${snapshot.questionId}.`, {
        code: 'INVALID_OPTION_ID',
      });
    }
  }
  return [...seen];
};

const resolveRandomizedAliases = (optionIds, aliasToCanonicalMap = null) => {
  if (!aliasToCanonicalMap) return optionIds;
  return optionIds.map((id) => {
    const mapped = aliasToCanonicalMap instanceof Map ? aliasToCanonicalMap.get(id) : aliasToCanonicalMap[id];
    if (!mapped) {
      throw AppError.badRequest(`Submitted option alias "${id}" is not valid for this delivery instance.`, {
        code: 'INVALID_OPTION_ID',
      });
    }
    return String(mapped);
  });
};

const validateSingleChoiceSelection = ({ snapshot, selectedOptionIds, optionAliasMap = null }) => {
  if (snapshot.questionType !== 'single_choice') {
    throw AppError.badRequest('Expected a single_choice MCQ snapshot.', { code: 'UNSUPPORTED_MCQ_TYPE' });
  }
  const raw = normalizeRawSelectionArray(selectedOptionIds);
  const resolved = resolveRandomizedAliases(raw, optionAliasMap);
  const uniqueIds = assertUniqueAndKnownOptions(snapshot, resolved);

  if (uniqueIds.length > 1) {
    throw AppError.badRequest('Single-choice questions accept at most 1 selected option.', {
      code: 'MULTIPLE_SELECTION_NOT_ALLOWED',
    });
  }

  return {
    valid: true,
    questionId: snapshot.questionId,
    questionType: snapshot.questionType,
    normalizedOptionIds: uniqueIds,
    isAnswered: uniqueIds.length === 1,
  };
};

const validateMultipleChoiceSelection = ({ snapshot, selectedOptionIds, optionAliasMap = null }) => {
  if (snapshot.questionType !== 'multiple_choice') {
    throw AppError.badRequest('Expected a multiple_choice MCQ snapshot.', { code: 'UNSUPPORTED_MCQ_TYPE' });
  }
  const raw = normalizeRawSelectionArray(selectedOptionIds);
  const resolved = resolveRandomizedAliases(raw, optionAliasMap);
  const uniqueIds = assertUniqueAndKnownOptions(snapshot, resolved);

  const orderIdx = new Map((snapshot.options || []).map((o, idx) => [String(o.optionId), idx]));
  const sorted = [...uniqueIds].sort((a, b) => (orderIdx.get(a) ?? 0) - (orderIdx.get(b) ?? 0));

  return {
    valid: true,
    questionId: snapshot.questionId,
    questionType: snapshot.questionType,
    normalizedOptionIds: sorted,
    isAnswered: sorted.length > 0,
  };
};

const validateTrueFalseSelection = ({ snapshot, selectedOptionIds, optionAliasMap = null }) => {
  if (snapshot.questionType !== 'true_false') {
    throw AppError.badRequest('Expected a true_false MCQ snapshot.', { code: 'UNSUPPORTED_MCQ_TYPE' });
  }
  if (!Array.isArray(snapshot.options) || snapshot.options.length !== 2) {
    throw AppError.badRequest('True/False snapshot must have exactly 2 options.', { code: 'INVALID_MCQ_SNAPSHOT' });
  }
  const raw = normalizeRawSelectionArray(selectedOptionIds);
  const resolved = resolveRandomizedAliases(raw, optionAliasMap);
  const uniqueIds = assertUniqueAndKnownOptions(snapshot, resolved);

  if (uniqueIds.length > 1) {
    throw AppError.badRequest('True/False questions accept at most 1 selected option.', {
      code: 'MULTIPLE_SELECTION_NOT_ALLOWED',
    });
  }

  return {
    valid: true,
    questionId: snapshot.questionId,
    questionType: snapshot.questionType,
    normalizedOptionIds: uniqueIds,
    isAnswered: uniqueIds.length === 1,
  };
};

const validateMcqSelection = ({ snapshot, selectedOptionIds, optionAliasMap = null }) => {
  if (!snapshot || !MCQ_TYPE_SET.has(snapshot.questionType)) {
    throw AppError.badRequest(`Question type "${snapshot?.questionType || 'unknown'}" is not a valid MCQ type.`, {
      code: 'UNSUPPORTED_MCQ_TYPE',
    });
  }
  if (snapshot.questionType === 'single_choice') {
    return validateSingleChoiceSelection({ snapshot, selectedOptionIds, optionAliasMap });
  }
  if (snapshot.questionType === 'multiple_choice') {
    return validateMultipleChoiceSelection({ snapshot, selectedOptionIds, optionAliasMap });
  }
  return validateTrueFalseSelection({ snapshot, selectedOptionIds, optionAliasMap });
};

module.exports = {
  normalizeRawSelectionArray,
  assertUniqueAndKnownOptions,
  resolveRandomizedAliases,
  validateSingleChoiceSelection,
  validateMultipleChoiceSelection,
  validateTrueFalseSelection,
  validateMcqSelection,
};
