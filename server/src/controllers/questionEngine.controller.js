// server/src/controllers/questionEngine.controller.js
// HTTP request handlers for DIKSHA Unified Question Engine (/api/question-engine, Module 28).

const advancedEngine = require('../services/questions/advancedQuestionEngine.service');
const {
  parse,
  unifiedDeliverySchema,
  unifiedValidateSchema,
  unifiedEvaluateSchema,
  manualGradePreviewSchema,
} = require('../validators/advancedEngine.validator');

const getMetadata = async (req, res, next) => {
  try {
    const data = advancedEngine.getQuestionEngineMetadata();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const deliverQuestions = async (req, res, next) => {
  try {
    const payload = parse(unifiedDeliverySchema, req.body);
    const data = await advancedEngine.buildUnifiedDelivery({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const validateResponse = async (req, res, next) => {
  try {
    const payload = parse(unifiedValidateSchema, req.body);
    const data = await advancedEngine.validateQuestionResponse({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const evaluateResponses = async (req, res, next) => {
  try {
    const payload = parse(unifiedEvaluateSchema, req.body);
    const data = await advancedEngine.evaluateQuestionResponses({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const manualGradePreview = async (req, res, next) => {
  try {
    const payload = parse(manualGradePreviewSchema, req.body);
    const data = advancedEngine.gradeManualPreview({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  deliverQuestions,
  validateResponse,
  evaluateResponses,
  manualGradePreview,
};
