// server/src/controllers/assessmentAttempt.controller.js
// Express HTTP request handlers for Student Assessment Attempt Runtime (/api/assessment-attempts, Module 30).

const attemptService = require('../services/assessmentAttempt.service');
const {
  parse,
  assessmentIdParamSchema,
  listAvailableQuerySchema,
  startAttemptSchema,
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

module.exports = {
  listAvailable,
  getInstructions,
  startAttempt,
};
