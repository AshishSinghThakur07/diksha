// server/src/controllers/result.controller.js
// Express REST Controller for Result Management System (/api/results, Module 33).

const {
  parse,
  resultIdParamSchema,
  assessmentIdParamSchema,
  quizIdParamSchema,
  studentIdParamSchema,
  consolidationPolicySchema,
  consolidateTermSchema,
  listResultsQuerySchema,
  transitionReasonSchema,
  requiredReasonSchema,
  correctResultSchema,
  bulkTransitionSchema,
  exportResultsQuerySchema,
} = require('../validators/result.validator');
const aggSvc = require('../services/results/resultAggregation.service');
const lifecycleSvc = require('../services/results/resultLifecycle.service');
const pubSvc = require('../services/results/resultPublication.service');
const querySvc = require('../services/results/resultQuery.service');
const exportSvc = require('../services/results/resultExport.service');

const listResults = async (req, res, next) => {
  try {
    const query = parse(listResultsQuerySchema, req.query || {});
    const data = await querySvc.listStaffResults({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getSummary = async (req, res, next) => {
  try {
    const data = await querySvc.getStaffResultSummary({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const exportResults = async (req, res, next) => {
  try {
    const query = parse(exportResultsQuerySchema, req.query || {});
    const out = await exportSvc.exportScopedResults({ access: req.access, query });
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.status(200).send(out.body);
  } catch (error) {
    next(error);
  }
};

const getMyResults = async (req, res, next) => {
  try {
    const query = parse(listResultsQuerySchema, req.query || {});
    const data = await querySvc.listStudentOwnResults({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getChildResults = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const query = parse(listResultsQuerySchema, req.query || {});
    const data = await querySvc.listParentChildResults({ access: req.access, studentId, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getResultById = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const data = await querySvc.getResultById({ access: req.access, resultId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAuditHistory = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const data = await querySvc.getAuditHistory
      ? await querySvc.getAuditHistory({ access: req.access, resultId })
      : await querySvc.getResultAuditHistory({ access: req.access, resultId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const consolidateAssessment = async (req, res, next) => {
  try {
    const { assessmentId } = parse(assessmentIdParamSchema, req.params);
    const options = parse(consolidationPolicySchema, req.body || {});
    const data = await aggSvc.consolidateAssessmentResults({ access: req.access, assessmentId, options });
    res.status(200).json({ success: true, message: 'Assessment results consolidated.', data });
  } catch (error) {
    next(error);
  }
};

const consolidateQuiz = async (req, res, next) => {
  try {
    const { quizId } = parse(quizIdParamSchema, req.params);
    const options = parse(consolidationPolicySchema, req.body || {});
    const data = await aggSvc.consolidateQuizResults({ access: req.access, quizId, options });
    res.status(200).json({ success: true, message: 'Quiz results consolidated.', data });
  } catch (error) {
    next(error);
  }
};

const consolidateTerm = async (req, res, next) => {
  try {
    const payload = parse(consolidateTermSchema, req.body || {});
    const data = await aggSvc.consolidateTermResults({ access: req.access, payload });
    res.status(200).json({ success: true, message: 'Term results consolidated.', data });
  } catch (error) {
    next(error);
  }
};

const submitForReview = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(transitionReasonSchema, req.body || {});
    const result = await lifecycleSvc.submitForReview({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, data: { result } });
  } catch (error) {
    next(error);
  }
};

const returnToDraft = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(transitionReasonSchema, req.body || {});
    const result = await lifecycleSvc.returnToDraft({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, data: { result } });
  } catch (error) {
    next(error);
  }
};

const finalizeResult = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(transitionReasonSchema, req.body || {});
    const result = await lifecycleSvc.finalizeResult({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, message: 'Result finalized.', data: { result } });
  } catch (error) {
    next(error);
  }
};

const publishResult = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(transitionReasonSchema, req.body || {});
    const result = await pubSvc.publishResult({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, message: 'Result published.', data: { result } });
  } catch (error) {
    next(error);
  }
};

const unpublishResult = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(requiredReasonSchema, req.body || {});
    const result = await pubSvc.unpublishResult({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, message: 'Result unpublished.', data: { result } });
  } catch (error) {
    next(error);
  }
};

const correctResult = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const payload = parse(correctResultSchema, req.body || {});
    const result = await pubSvc.correctResult({ access: req.access, resultId, payload });
    res.status(200).json({ success: true, message: 'Result correction recorded.', data: { result } });
  } catch (error) {
    next(error);
  }
};

const archiveResult = async (req, res, next) => {
  try {
    const { resultId } = parse(resultIdParamSchema, req.params);
    const { reason } = parse(transitionReasonSchema, req.body || {});
    const result = await lifecycleSvc.archiveResult({ access: req.access, resultId, reason });
    res.status(200).json({ success: true, message: 'Result archived.', data: { result } });
  } catch (error) {
    next(error);
  }
};

const bulkTransition = async (req, res, next) => {
  try {
    const { resultIds, action, reason } = parse(bulkTransitionSchema, req.body || {});
    const data = await pubSvc.bulkTransitionResults({ access: req.access, resultIds, action, reason });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listResults,
  getSummary,
  exportResults,
  getMyResults,
  getChildResults,
  getResultById,
  getAuditHistory,
  consolidateAssessment,
  consolidateQuiz,
  consolidateTerm,
  submitForReview,
  returnToDraft,
  finalizeResult,
  publishResult,
  unpublishResult,
  correctResult,
  archiveResult,
  bulkTransition,
};
