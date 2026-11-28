// server/src/controllers/quiz.controller.js
// Express HTTP request handlers for Interactive Quiz System (/api/quizzes, Module 32).

const quizService = require('../services/quiz.service');
const {
  parse,
  quizIdParamSchema,
  createQuizSchema,
  updateQuizSchema,
  listQuizzesQuerySchema,
} = require('../validators/quiz.validator');

const createQuiz = async (req, res, next) => {
  try {
    const payload = parse(createQuizSchema, req.body || {});
    const quiz = await quizService.createQuiz({ access: req.access, payload });
    res.status(201).json({ success: true, message: 'Quiz created cleanly.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const listQuizzes = async (req, res, next) => {
  try {
    const query = parse(listQuizzesQuerySchema, req.query);
    const data = await quizService.listQuizzes({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuizById = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const includeAnswerKey = req.query?.includeAnswerKey === 'true';
    const data = await quizService.getQuizById({ access: req.access, quizId, includeAnswerKey });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateQuiz = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const payload = parse(updateQuizSchema, req.body || {});
    const quiz = await quizService.updateQuiz({ access: req.access, quizId, payload });
    res.status(200).json({ success: true, message: 'Quiz updated cleanly.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const publishQuiz = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const quiz = await quizService.publishQuiz({ access: req.access, quizId });
    res.status(200).json({ success: true, message: 'Quiz published successfully.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const closeQuiz = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const quiz = await quizService.closeQuiz({ access: req.access, quizId });
    res.status(200).json({ success: true, message: 'Quiz closed.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const archiveQuiz = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const quiz = await quizService.archiveQuiz({ access: req.access, quizId });
    res.status(200).json({ success: true, message: 'Quiz archived.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createQuiz,
  listQuizzes,
  getQuizById,
  updateQuiz,
  publishQuiz,
  closeQuiz,
  archiveQuiz,
};
