// server/src/services/questions/imageMultiPart.engine.js
// Validation & deterministic/hybrid evaluation adapters for Image-Based and Multi-Part questions (Module 28).

const AppError = require('../../utils/AppError');
const { createMcqQuestionSnapshot } = require('../mcq/mcqContracts');
const { evaluateSingleMcqResponse } = require('../mcq/objectiveEvaluation.service');
const { validateMcqSelection } = require('../mcq/mcqValidation.service');
const { evaluateFillBlankResponse, validateFillBlankResponse } = require('./fillBlank.engine');
const { evaluateTextAnswerResponse, validateTextAnswerResponse } = require('./textAnswer.engine');
const {
  evaluateCompositeQuestionResponse,
  evaluateNumericalResponse,
  validateCompositeSubResponses,
  validateNumericalResponse,
} = require('./numericalPassage.engine');

const assertHasImageAttachment = (question) => {
  if (!Array.isArray(question?.attachmentFileIds) || question.attachmentFileIds.length < 1) {
    throw AppError.badRequest('Image-based question requires an attached diagram or image file.', {
      code: 'IMAGE_ATTACHMENT_REQUIRED',
    });
  }
};

const getImageChoiceSnapshot = (question) =>
  createMcqQuestionSnapshot({
    ...question,
    _id: String(question._id || question.questionId || 'img_q'),
    questionType:
      question?.typeConfig?.imageQuestion?.interactionMode === 'multiple_choice' ? 'multiple_choice' : 'single_choice',
    answerKey: {
      correctOptionIds:
        question?.answerKey?.correctOptionIds?.length > 0
          ? question.answerKey.correctOptionIds
          : [question?.options?.[0]?.optionId || 'opt_1'],
    },
  });

const validateImageBasedResponse = ({ question, response = {} }) => {
  assertHasImageAttachment(question);
  const mode = question?.typeConfig?.imageQuestion?.interactionMode || 'single_choice';

  if (mode === 'single_choice' || mode === 'multiple_choice') {
    const snap = getImageChoiceSnapshot(question);
    const val = validateMcqSelection({ snapshot: snap, selectedOptionIds: response?.selectedOptionIds || [] });
    return { valid: true, mode, response: { selectedOptionIds: val.normalizedOptionIds }, isAnswered: val.isAnswered };
  }
  if (mode === 'fill_blank') {
    const val = validateFillBlankResponse({ question, response });
    return { valid: true, mode, response: { blankResponses: val.blankResponses }, isAnswered: val.isAnswered };
  }
  if (mode === 'numerical') {
    const val = validateNumericalResponse({ question, response });
    return { valid: true, mode, response: { numericalValue: val.numericalValue }, isAnswered: val.isAnswered };
  }
  const val = validateTextAnswerResponse({ question, response });
  return { valid: true, mode, response: { textResponse: val.textResponse, wordCount: val.wordCount }, isAnswered: val.isAnswered };
};

const evaluateImageBasedResponse = ({ question, response = {}, includeAnswerKey = false }) => {
  assertHasImageAttachment(question);
  const mode = question?.typeConfig?.imageQuestion?.interactionMode || 'single_choice';

  if (mode === 'single_choice' || mode === 'multiple_choice') {
    const snap = createMcqQuestionSnapshot({
      ...question,
      _id: String(question._id || question.questionId || 'img_q'),
      questionType: mode,
    });
    const evalRes = evaluateSingleMcqResponse({
      snapshot: snap,
      selectedOptionIds: response?.selectedOptionIds || [],
      includeAnswerKey,
    });
    return {
      ...evalRes,
      questionType: 'image_based',
      interactionMode: mode,
      rawResponse: { selectedOptionIds: evalRes.selectedOptionIds },
    };
  }

  if (mode === 'fill_blank') {
    const evalRes = evaluateFillBlankResponse({ question, response, includeAnswerKey });
    return { ...evalRes, questionType: 'image_based', interactionMode: mode };
  }

  if (mode === 'numerical') {
    const evalRes = evaluateNumericalResponse({ question, response, includeAnswerKey });
    return { ...evalRes, questionType: 'image_based', interactionMode: mode };
  }

  const evalRes = evaluateTextAnswerResponse({ question, response, includeAnswerKey });
  return { ...evalRes, questionType: 'image_based', interactionMode: mode };
};

const validateMultiPartResponse = ({ question, response = {} }) =>
  validateCompositeSubResponses({ question, response });

const evaluateMultiPartResponse = ({ question, response = {}, includeAnswerKey = false }) =>
  evaluateCompositeQuestionResponse({ question, response, includeAnswerKey });

module.exports = {
  validateImageBasedResponse,
  evaluateImageBasedResponse,
  validateMultiPartResponse,
  evaluateMultiPartResponse,
};
