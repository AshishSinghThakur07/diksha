// server/src/controllers/question.controller.js
// HTTP request handlers for DIKSHA Question Bank (/api/questions, Module 26).

const questionService = require('../services/question.service');
const {
  parse,
  questionIdParamSchema,
  createQuestionSchema,
  updateQuestionSchema,
  checkDuplicateSchema,
  listQuestionsQuerySchema,
  summaryQuerySchema,
} = require('../validators/questionBank.validator');

const getMetadata = async (req, res, next) => {
  try {
    const data = await questionService.getMetadata({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getSummary = async (req, res, next) => {
  try {
    const query = parse(summaryQuerySchema, req.query);
    const data = await questionService.getSummary({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const checkDuplicate = async (req, res, next) => {
  try {
    const payload = parse(checkDuplicateSchema, req.body);
    const data = await questionService.checkDuplicate({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createQuestion = async (req, res, next) => {
  try {
    const payload = parse(createQuestionSchema, req.body);
    const result = await questionService.createQuestion({ access: req.access, payload });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated
        ? 'Existing question returned for duplicate request.'
        : 'Question created successfully.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listQuestions = async (req, res, next) => {
  try {
    const query = parse(listQuestionsQuerySchema, req.query);
    const data = await questionService.listQuestions({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuestionById = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.getQuestionById({
      access: req.access,
      questionId: id,
      includeAnswerKey: true,
    });
    res.status(200).json({ success: true, data: { question } });
  } catch (error) {
    next(error);
  }
};

const updateQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const payload = parse(updateQuestionSchema, req.body);
    const question = await questionService.updateQuestion({
      access: req.access,
      questionId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Question updated (new version saved).',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const archiveQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.archiveQuestion({
      access: req.access,
      questionId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question archived.',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

const restoreQuestion = async (req, res, next) => {
  try {
    const { id } = parse(questionIdParamSchema, req.params);
    const question = await questionService.restoreQuestion({
      access: req.access,
      questionId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question restored to draft.',
      data: { question },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  getSummary,
  checkDuplicate,
  createQuestion,
  listQuestions,
  getQuestionById,
  updateQuestion,
  archiveQuestion,
  restoreQuestion,
};
