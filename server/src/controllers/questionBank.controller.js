// server/src/controllers/questionBank.controller.js
// HTTP request handlers for Question Bank Collections (/api/question-banks, Module 26).

const questionBankService = require('../services/questionBank.service');
const {
  parse,
  bankIdParamSchema,
  bankQuestionParamSchema,
  createQuestionBankSchema,
  updateQuestionBankSchema,
  listQuestionBanksQuerySchema,
  bankQuestionsAddSchema,
  bankQuestionsReorderSchema,
  previewQuestionQuerySchema,
} = require('../validators/questionBank.validator');

const createQuestionBank = async (req, res, next) => {
  try {
    const payload = parse(createQuestionBankSchema, req.body);
    const result = await questionBankService.createQuestionBank({ access: req.access, payload });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated ? 'Existing question bank returned for duplicate request.' : 'Question bank created.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listQuestionBanks = async (req, res, next) => {
  try {
    const query = parse(listQuestionBanksQuerySchema, req.query);
    const data = await questionBankService.listQuestionBanks({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuestionBankById = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const query = parse(previewQuestionQuerySchema, req.query);
    const data = await questionBankService.getQuestionBankById({
      access: req.access,
      bankId: id,
      includeQuestions: true,
      includeAnswerKey: Boolean(query.includeAnswerKey),
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateQuestionBank = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const payload = parse(updateQuestionBankSchema, req.body);
    const questionBank = await questionBankService.updateQuestionBank({
      access: req.access,
      bankId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Question bank updated.',
      data: { questionBank },
    });
  } catch (error) {
    next(error);
  }
};

const archiveQuestionBank = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const questionBank = await questionBankService.archiveQuestionBank({
      access: req.access,
      bankId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question bank archived.',
      data: { questionBank },
    });
  } catch (error) {
    next(error);
  }
};

const restoreQuestionBank = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const questionBank = await questionBankService.restoreQuestionBank({
      access: req.access,
      bankId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Question bank restored.',
      data: { questionBank },
    });
  } catch (error) {
    next(error);
  }
};

const addQuestionsToBank = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const { questionIds } = parse(bankQuestionsAddSchema, req.body);
    const data = await questionBankService.addQuestionsToBank({
      access: req.access,
      bankId: id,
      questionIds,
    });
    res.status(200).json({
      success: true,
      message: 'Questions added to collection.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const removeQuestionFromBank = async (req, res, next) => {
  try {
    const { id, questionId } = parse(bankQuestionParamSchema, req.params);
    const data = await questionBankService.removeQuestionFromBank({
      access: req.access,
      bankId: id,
      questionId,
    });
    res.status(200).json({
      success: true,
      message: 'Question removed from collection.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const reorderBankQuestions = async (req, res, next) => {
  try {
    const { id } = parse(bankIdParamSchema, req.params);
    const { orderedQuestionIds } = parse(bankQuestionsReorderSchema, req.body);
    const data = await questionBankService.reorderBankQuestions({
      access: req.access,
      bankId: id,
      orderedQuestionIds,
    });
    res.status(200).json({
      success: true,
      message: 'Collection question order updated.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createQuestionBank,
  listQuestionBanks,
  getQuestionBankById,
  updateQuestionBank,
  archiveQuestionBank,
  restoreQuestionBank,
  addQuestionsToBank,
  removeQuestionFromBank,
  reorderBankQuestions,
};
