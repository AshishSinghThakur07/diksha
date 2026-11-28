// server/src/controllers/assessmentAttempt.controller.js
// Express HTTP request handlers for Student Assessment Attempt Runtime (/api/assessment-attempts, Module 30).

const attemptService = require('../services/assessmentAttempt.service');
const {
  parse,
  assessmentIdParamSchema,
  attemptIdParamSchema,
  attemptQuestionParamSchema,
  listAvailableQuerySchema,
  listAssessmentAttemptsQuerySchema,
  startAttemptSchema,
  saveResponseSchema,
  batchSaveResponsesSchema,
  markReviewSchema,
  submitAttemptSchema,
  invalidateAttemptSchema,
} = require('../validators/assessmentAttempt.validator');

const listAvailable = async (req, res, next) => {
  try {
    const query = parse(listAvailableQuerySchema, req.query);
    const data = await attemptService.listAvailableAssessments({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getInstructions = async (req, res, next) => {
  try {
    const { assessmentId } = parse(assessmentIdParamSchema, req.params);
    const data = await attemptService.getAssessmentInstructions({ access: req.access, assessmentId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const startAttempt = async (req, res, next) => {
  try {
    const { assessmentId } = parse(assessmentIdParamSchema, req.params);
    const payload = parse(startAttemptSchema, req.body || {});
    const data = await attemptService.startOrResumeAttempt({
      access: req.access,
      assessmentId,
      payload,
    });
    res.status(data.resumed ? 200 : 201).json({
      success: true,
      message: data.resumed ? 'Resumed active attempt.' : 'Assessment attempt started.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getAttempt = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const data = await attemptService.getAttemptById({ access: req.access, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const resumeAttempt = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const data = await attemptService.resumeEligibleAttempt({ access: req.access, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getResponseState = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const data = await attemptService.getResponseState({ access: req.access, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAttemptStatus = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const data = await attemptService.getAttemptStatus({ access: req.access, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAttemptTimer = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const data = await attemptService.getAttemptTimer({ access: req.access, attemptId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const saveResponse = async (req, res, next) => {
  try {
    const { attemptId, questionId } = parse(attemptQuestionParamSchema, req.params);
    const payload = parse(saveResponseSchema, req.body || {});
    const data = await attemptService.saveQuestionResponse({
      access: req.access,
      attemptId,
      questionId,
      payload,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const batchSaveResponses = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const payload = parse(batchSaveResponsesSchema, req.body || {});
    const data = await attemptService.batchSaveResponses({
      access: req.access,
      attemptId,
      payload,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const markQuestionForReview = async (req, res, next) => {
  try {
    const { attemptId, questionId } = parse(attemptQuestionParamSchema, req.params);
    const { markedForReview } = parse(markReviewSchema, req.body || {});
    const data = await attemptService.markQuestionForReview({
      access: req.access,
      attemptId,
      questionId,
      markedForReview,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const submitAttempt = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const payload = parse(submitAttemptSchema, req.body || {});
    const data = await attemptService.submitAttempt({
      access: req.access,
      attemptId,
      payload,
    });
    res.status(200).json({
      success: true,
      message: data.deduplicated ? 'Submission already recorded.' : 'Assessment attempt submitted successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const listAssessmentAttempts = async (req, res, next) => {
  try {
    const { assessmentId } = parse(assessmentIdParamSchema, req.params);
    const query = parse(listAssessmentAttemptsQuerySchema, req.query);
    const data = await attemptService.listAssessmentAttemptsForStaff({
      access: req.access,
      assessmentId,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const invalidateAttempt = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const { reason } = parse(invalidateAttemptSchema, req.body);
    const attempt = await attemptService.invalidateAttempt({ access: req.access, attemptId, reason });
    res.status(200).json({ success: true, message: 'Attempt invalidated.', data: { attempt } });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listAvailable,
  getInstructions,
  startAttempt,
  getAttempt,
  resumeAttempt,
  getResponseState,
  getAttemptStatus,
  getAttemptTimer,
  saveResponse,
  batchSaveResponses,
  markQuestionForReview,
  submitAttempt,
  listAssessmentAttempts,
  invalidateAttempt,
};
