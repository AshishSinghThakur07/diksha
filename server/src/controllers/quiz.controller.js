// server/src/controllers/quiz.controller.js
// Express HTTP request handlers for Interactive Quiz System (/api/quizzes, Module 32).

const quizService = require('../services/quiz.service');
const quizQuestionsSvc = require('../services/quizQuestions.service');
const quizExecSvc = require('../services/quizExecution.service');
const {
  parse,
  quizIdParamSchema,
  quizAttemptParamSchema,
  createQuizSchema,
  updateQuizSchema,
  listQuizzesQuerySchema,
  studentQuizDetailQuerySchema,
  quizOverviewQuerySchema,
  selectQuizQuestionsSchema,
  sampleQuizPoolSchema,
  createSelfPracticeQuizSchema,
  startQuizAttemptSchema,
  saveQuizResponsesPayloadSchema,
  submitQuizSchema,
} = require('../validators/quiz.validator');
const { objectIdSchema } = require('../validators/branch.validator');
const { z } = require('zod');

const quizQuestionParamSchema = z.strictObject({ quizId: objectIdSchema, questionId: objectIdSchema });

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

const listAvailableQuizzes = async (req, res, next) => {
  try {
    const query = parse(listQuizzesQuerySchema, req.query);
    const data = await quizService.listAvailableQuizzesForStudent({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuizDetails = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const query = parse(studentQuizDetailQuerySchema, req.query);
    const data = await quizService.getQuizDetailForStudent({ access: req.access, quizId, query });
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

const selectQuestions = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const payload = parse(selectQuizQuestionsSchema, req.body || {});
    const quiz = await quizQuestionsSvc.selectQuizQuestions({ access: req.access, quizId, payload });
    res.status(200).json({ success: true, message: 'Quiz questions updated.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const removeQuestion = async (req, res, next) => {
  try {
    const { quizId, questionId } = parse(quizQuestionParamSchema, req.params);
    const quiz = await quizQuestionsSvc.removeQuizQuestion({ access: req.access, quizId, questionId });
    res.status(200).json({ success: true, message: 'Question removed from quiz.', data: { quiz } });
  } catch (error) {
    next(error);
  }
};

const samplePool = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const payload = parse(sampleQuizPoolSchema, req.body || {});
    const data = await quizQuestionsSvc.sampleQuizPool({ access: req.access, quizId, payload });
    res.status(200).json({ success: true, message: 'Questions sampled cleanly.', data });
  } catch (error) {
    next(error);
  }
};

const createSelfPractice = async (req, res, next) => {
  try {
    const payload = parse(createSelfPracticeQuizSchema, req.body || {});
    const data = await quizQuestionsSvc.createSelfPracticeQuiz({ access: req.access, payload });
    res.status(201).json({ success: true, message: 'Self-practice quiz ready.', data });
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

const startAttempt = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const payload = parse(startQuizAttemptSchema, req.body || {});
    const data = await quizExecSvc.startOrResumeQuizAttempt({ access: req.access, quizId, payload });
    res.status(data.resumed ? 200 : 201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const saveAttemptResponses = async (req, res, next) => {
  try {
    const { quizId, attemptId } = parse(quizAttemptParamSchema, req.params);
    const payload = parse(saveQuizResponsesPayloadSchema, req.body || {});
    const data = await quizExecSvc.saveQuizResponses({ access: req.access, quizId, attemptId, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const submitAttempt = async (req, res, next) => {
  try {
    const { quizId, attemptId } = parse(quizAttemptParamSchema, req.params);
    const payload = parse(submitQuizSchema, req.body || {});
    const data = await quizExecSvc.submitQuizAttempt({ access: req.access, quizId, attemptId, payload });
    res.status(200).json({ success: true, message: 'Quiz attempt submitted.', data });
  } catch (error) {
    next(error);
  }
};

const getAttemptResult = async (req, res, next) => {
  try {
    const { quizId, attemptId } = parse(quizAttemptParamSchema, req.params);
    const data = await quizExecSvc.getQuizAttemptResult({ access: req.access, quizId, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuizOverview = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const query = parse(quizOverviewQuerySchema, req.query);
    const data = await quizExecSvc.getQuizOverviewForStaff({ access: req.access, quizId, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createQuiz,
  listQuizzes,
  listAvailableQuizzes,
  getQuizById,
  getQuizDetails,
  updateQuiz,
  selectQuestions,
  removeQuestion,
  samplePool,
  createSelfPractice,
  publishQuiz,
  closeQuiz,
  archiveQuiz,
  startAttempt,
  saveAttemptResponses,
  submitAttempt,
  getAttemptResult,
  getQuizOverview,
};
