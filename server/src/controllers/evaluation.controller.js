// server/src/controllers/evaluation.controller.js
// Express HTTP request handlers for Assessment Evaluation Engine (/api/evaluations, Module 31).

const evalSvc = require('../services/evaluation/assessmentEvaluation.service');
const manualSvc = require('../services/evaluation/evaluationManual.service');
const {
  parse,
  attemptIdParamSchema,
  assessmentIdParamSchema,
  attemptQuestionParamSchema,
  triggerEvaluationSchema,
  getEvaluationQuerySchema,
  manualQueueQuerySchema,
  manualGradeQuestionSchema,
  finalizeEvaluationSchema,
  reEvaluateSchema,
  listAssessmentEvaluationsQuerySchema,
} = require('../validators/evaluation.validator');

const triggerEvaluation = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const policyOverrides = parse(triggerEvaluationSchema, req.body || {});
    const data = await evalSvc.triggerAttemptEvaluationForStaff({
      access: req.access,
      attemptId,
      policyOverrides,
    });
    res.status(data.deduplicated ? 200 : 201).json({
      success: true,
      message: data.deduplicated ? 'Evaluation already completed.' : 'Attempt evaluated cleanly.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const getAttemptEvaluation = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const { includeQuestions, includeAnswerKey } = parse(getEvaluationQuerySchema, req.query);
    const data = await evalSvc.getEvaluationForAttempt({
      access: req.access,
      attemptId,
      includeQuestions,
      includeAnswerKey,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAttemptQuestionEvaluations = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const { includeAnswerKey } = parse(getEvaluationQuerySchema, req.query);
    const data = await evalSvc.getQuestionEvaluationsForAttempt({
      access: req.access,
      attemptId,
      includeAnswerKey,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getQuestionHistory = async (req, res, next) => {
  try {
    const { attemptId, questionId } = parse(attemptQuestionParamSchema, req.params);
    const data = await manualSvc.getQuestionEvaluationHistory({
      access: req.access,
      attemptId,
      questionId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listManualQueue = async (req, res, next) => {
  try {
    const query = parse(manualQueueQuerySchema, req.query);
    const data = await manualSvc.listManualReviewQueue({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const gradeManualQuestion = async (req, res, next) => {
  try {
    const { attemptId, questionId } = parse(attemptQuestionParamSchema, req.params);
    const payload = parse(manualGradeQuestionSchema, req.body || {});
    const data = await manualSvc.gradeManualQuestion({
      access: req.access,
      attemptId,
      questionId,
      payload,
    });
    res.status(200).json({
      success: true,
      message: payload.isDraft ? 'Manual draft evaluation saved.' : 'Question evaluation marks recorded.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const finalizeEvaluation = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const { reason } = parse(finalizeEvaluationSchema, req.body || {});
    const data = await evalSvc.finalizeAttemptEvaluation({
      access: req.access,
      attemptId,
      reason,
    });
    res.status(200).json({
      success: true,
      message: 'Evaluation finalized successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const reEvaluateAttempt = async (req, res, next) => {
  try {
    const { attemptId } = parse(attemptIdParamSchema, req.params);
    const payload = parse(reEvaluateSchema, req.body || {});
    const data = await evalSvc.reEvaluateAttempt({
      access: req.access,
      attemptId,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Attempt re-evaluated successfully.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const listAssessmentEvaluations = async (req, res, next) => {
  try {
    const { assessmentId } = parse(assessmentIdParamSchema, req.params);
    const query = parse(listAssessmentEvaluationsQuerySchema, req.query);
    const data = await evalSvc.listAssessmentEvaluationsForStaff({
      access: req.access,
      assessmentId,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  triggerEvaluation,
  getAttemptEvaluation,
  getAttemptQuestionEvaluations,
  getQuestionHistory,
  listManualQueue,
  gradeManualQuestion,
  finalizeEvaluation,
  reEvaluateAttempt,
  listAssessmentEvaluations,
};
