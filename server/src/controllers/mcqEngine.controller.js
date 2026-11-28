// server/src/controllers/mcqEngine.controller.js
// HTTP request handlers for DIKSHA MCQ Engine preview, validation & evaluation sandbox (/api/mcq-engine, Module 27).

const mcqEngineService = require('../services/mcq/mcqEngine.service');
const {
  parse,
  deliveryPreviewSchema,
  validateResponseSchema,
  evaluatePreviewSchema,
} = require('../validators/mcqEngine.validator');

const getPolicies = async (req, res, next) => {
  try {
    const data = mcqEngineService.getEnginePolicies();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const deliveryPreview = async (req, res, next) => {
  try {
    const payload = parse(deliveryPreviewSchema, req.body);
    const data = await mcqEngineService.buildDeliveryPreview({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const validateResponse = async (req, res, next) => {
  try {
    const payload = parse(validateResponseSchema, req.body);
    const data = await mcqEngineService.validateCandidateResponse({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const evaluatePreview = async (req, res, next) => {
  try {
    const payload = parse(evaluatePreviewSchema, req.body);
    const data = await mcqEngineService.evaluatePreviewSubmission({ access: req.access, payload });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPolicies,
  deliveryPreview,
  validateResponse,
  evaluatePreview,
};
