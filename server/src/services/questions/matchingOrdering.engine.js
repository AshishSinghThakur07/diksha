// server/src/services/questions/matchingOrdering.engine.js
// Deterministic delivery, strict validation & exact/partial evaluation for Matching Pairs and Ordering questions (Module 28).

const AppError = require('../../utils/AppError');
const { roundMarks } = require('../mcq/mcqContracts');
const { shuffleArrayDeterministic } = require('../mcq/mcqRandomization.service');

// ─── MATCHING PAIRS ──────────────────────────────────────────────────────────

const buildMatchingDeliveryConfig = ({ question, seed = 'matching-seed' }) => {
  const leftItems = (question?.typeConfig?.matching?.leftItems || []).map((item, idx) => ({
    itemId: String(item.itemId),
    text: item.text,
    attachmentFileId: item.attachmentFileId ? String(item.attachmentFileId) : null,
    index: idx,
  }));
  const rawRight = (question?.typeConfig?.matching?.rightItems || []).map((item) => ({
    itemId: String(item.itemId),
    text: item.text,
    attachmentFileId: item.attachmentFileId ? String(item.attachmentFileId) : null,
  }));
  const shouldShuffle = question?.typeConfig?.matching?.shuffleRightDefault !== false;
  const rightItems = shouldShuffle
    ? shuffleArrayDeterministic(rawRight, `${seed}:match:${question._id || question.questionId || 'q'}`)
    : rawRight;

  return { leftItems, rightItems };
};

const validateMatchingResponse = ({ question, response = {} }) => {
  const leftItems = question?.typeConfig?.matching?.leftItems || [];
  const rightItems = question?.typeConfig?.matching?.rightItems || [];
  const leftSet = new Set(leftItems.map((i) => String(i.itemId)));
  const rightSet = new Set(rightItems.map((i) => String(i.itemId)));

  const rawPairs = response?.matchingPairs;
  if (rawPairs === undefined || rawPairs === null) {
    return { valid: true, matchingPairs: [], isAnswered: false };
  }
  if (!Array.isArray(rawPairs)) {
    throw AppError.badRequest('matchingPairs must be an array.', { code: 'INVALID_MATCHING_PAYLOAD' });
  }

  const seenLeft = new Set();
  const normalizedPairs = [];
  for (const pair of rawPairs) {
    if (!pair || typeof pair !== 'object' || typeof pair.leftId !== 'string' || typeof pair.rightId !== 'string') {
      throw AppError.badRequest('Each matching pair requires string leftId and rightId.', {
        code: 'INVALID_MATCHING_PAYLOAD',
      });
    }
    const leftId = pair.leftId.trim();
    const rightId = pair.rightId.trim();
    if (!leftSet.has(leftId)) {
      throw AppError.badRequest(`Unknown left matching item "${leftId}".`, { code: 'INVALID_MATCHING_ID' });
    }
    if (!rightSet.has(rightId)) {
      throw AppError.badRequest(`Unknown right matching item "${rightId}".`, { code: 'INVALID_MATCHING_ID' });
    }
    if (seenLeft.has(leftId)) {
      throw AppError.badRequest(`Duplicate pairing submitted for left item "${leftId}".`, {
        code: 'DUPLICATE_MATCHING_PAIR',
      });
    }
    seenLeft.add(leftId);
    normalizedPairs.push({ leftId, rightId });
  }

  return {
    valid: true,
    matchingPairs: normalizedPairs,
    isAnswered: normalizedPairs.length > 0,
  };
};

const evaluateMatchingResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { matchingPairs, isAnswered } = validateMatchingResponse({ question, response });
  const leftItems = question?.typeConfig?.matching?.leftItems || [];
  const marks = Number(question.marks ?? 1);
  const negativeMarks = Number(question.negativeMarks ?? 0);

  if (!isAnswered) {
    return {
      questionType: 'matching',
      evaluationStatus: 'unanswered',
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(marks, 2),
      rawResponse: { matchingPairs: [] },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  const keyByLeft = new Map((question.answerKey?.matchingPairs || []).map((p) => [String(p.leftId), String(p.rightId)]));
  const subByLeft = new Map(matchingPairs.map((p) => [p.leftId, p.rightId]));

  let matchedCount = 0;
  const pairBreakdown = leftItems.map((item) => {
    const lid = String(item.itemId);
    const submittedRightId = subByLeft.get(lid) || null;
    const expectedRightId = keyByLeft.get(lid) || null;
    const matched = Boolean(submittedRightId && expectedRightId && submittedRightId === expectedRightId);
    if (matched) matchedCount += 1;
    return { leftId: lid, submittedRightId, matched };
  });

  const totalLeft = Math.max(1, leftItems.length);
  const allMatched = matchedCount === totalLeft && matchingPairs.length === totalLeft;
  let evaluationStatus = 'incorrect';
  let awardedMarks = roundMarks(-negativeMarks, 2);

  if (allMatched) {
    evaluationStatus = 'correct';
    awardedMarks = roundMarks(marks, 2);
  } else if (question.partialMarkingAllowed && matchedCount > 0) {
    evaluationStatus = 'partial';
    awardedMarks = roundMarks((matchedCount / totalLeft) * marks, 2);
  }

  return {
    questionType: 'matching',
    evaluationStatus,
    isCorrect: allMatched,
    awardedMarks,
    maxMarks: roundMarks(marks, 2),
    matchedCount,
    totalCount: totalLeft,
    pairBreakdown,
    rawResponse: { matchingPairs },
    ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
  };
};

// ─── ORDERING / SEQUENCING ───────────────────────────────────────────────────

const buildOrderingDeliveryConfig = ({ question, seed = 'ordering-seed' }) => {
  const rawItems = (question?.typeConfig?.ordering?.items || []).map((item) => ({
    itemId: String(item.itemId),
    text: item.text,
  }));
  const shouldShuffle = question?.typeConfig?.ordering?.shuffleDefault !== false;
  const items = shouldShuffle
    ? shuffleArrayDeterministic(rawItems, `${seed}:order:${question._id || question.questionId || 'q'}`)
    : rawItems;

  return { items };
};

const validateOrderingResponse = ({ question, response = {} }) => {
  const items = question?.typeConfig?.ordering?.items || [];
  const validSet = new Set(items.map((i) => String(i.itemId)));
  const rawOrdered = response?.orderedIds;

  if (rawOrdered === undefined || rawOrdered === null || (Array.isArray(rawOrdered) && rawOrdered.length === 0)) {
    return { valid: true, orderedIds: [], isAnswered: false };
  }
  if (!Array.isArray(rawOrdered)) {
    throw AppError.badRequest('orderedIds must be an array of item IDs.', { code: 'INVALID_ORDERING_PAYLOAD' });
  }

  const seen = new Set();
  const normalized = [];
  for (const rawId of rawOrdered) {
    if (typeof rawId !== 'string' || !rawId.trim()) {
      throw AppError.badRequest('Each ordering item ID must be a non-empty string.', { code: 'INVALID_ORDERING_ID' });
    }
    const id = rawId.trim();
    if (!validSet.has(id)) {
      throw AppError.badRequest(`Unknown ordering item "${id}".`, { code: 'INVALID_ORDERING_ID' });
    }
    if (seen.has(id)) {
      throw AppError.badRequest(`Duplicate ordering item "${id}" in sequence.`, { code: 'DUPLICATE_ORDERING_ID' });
    }
    seen.add(id);
    normalized.push(id);
  }

  if (normalized.length !== items.length) {
    throw AppError.badRequest(`Submitted sequence must contain all ${items.length} items.`, {
      code: 'INCOMPLETE_ORDERING_SEQUENCE',
    });
  }

  return {
    valid: true,
    orderedIds: normalized,
    isAnswered: true,
  };
};

const evaluateOrderingResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  const { orderedIds, isAnswered } = validateOrderingResponse({ question, response });
  const marks = Number(question.marks ?? 1);
  const negativeMarks = Number(question.negativeMarks ?? 0);

  if (!isAnswered) {
    return {
      questionType: 'ordering',
      evaluationStatus: 'unanswered',
      isCorrect: false,
      awardedMarks: 0,
      maxMarks: roundMarks(marks, 2),
      rawResponse: { orderedIds: [] },
      ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
    };
  }

  const expectedOrder = (question.answerKey?.correctOrderIds || []).map(String);
  const total = Math.max(1, expectedOrder.length);
  let matchedPositions = 0;

  for (let i = 0; i < total; i += 1) {
    if (orderedIds[i] === expectedOrder[i]) matchedPositions += 1;
  }

  const exactMatch = matchedPositions === total;
  let evaluationStatus = 'incorrect';
  let awardedMarks = roundMarks(-negativeMarks, 2);

  if (exactMatch) {
    evaluationStatus = 'correct';
    awardedMarks = roundMarks(marks, 2);
  } else if (question.partialMarkingAllowed && matchedPositions > 0) {
    evaluationStatus = 'partial';
    awardedMarks = roundMarks((matchedPositions / total) * marks, 2);
  }

  return {
    questionType: 'ordering',
    evaluationStatus,
    isCorrect: exactMatch,
    awardedMarks,
    maxMarks: roundMarks(marks, 2),
    matchedPositions,
    totalPositions: total,
    rawResponse: { orderedIds },
    ...(includeAnswerKey ? { answerKey: question.answerKey, explanation: question.explanation || '' } : {}),
  };
};

module.exports = {
  buildMatchingDeliveryConfig,
  validateMatchingResponse,
  evaluateMatchingResponse,
  buildOrderingDeliveryConfig,
  validateOrderingResponse,
  evaluateOrderingResponse,
};
