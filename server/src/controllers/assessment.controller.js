// server/src/controllers/assessment.controller.js
// Express HTTP request handlers for DIKSHA Assessment Builder (/api/assessments, Module 29).

const assessmentService = require('../services/assessment.service');
const {
  parse,
  assessmentIdParamSchema,
  assessmentQuestionParamSchema,
  createAssessmentSchema,
  updateAssessmentSchema,
  listAssessmentsQuerySchema,
  summaryQuerySchema,
  detailQuerySchema,
  addAssessmentQuestionsSchema,
  updateAssessmentQuestionSchema,
  reorderAssessmentQuestionsSchema,
  sampleRandomPoolSchema,
  publishAssessmentSchema,
  createRevisionSchema,
} = require('../validators/assessment.validator');

const getSummary = async (req, res, next) => {
  try {
    const query = parse(summaryQuerySchema, req.query);
    const data = await assessmentService.getSummary({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMetadata = async (req, res, next) => {
  try {
    const data = await assessmentService.getMetadata({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createAssessment = async (req, res, next) => {
  try {
    const payload = parse(createAssessmentSchema, req.body);
    const data = await assessmentService.createAssessment({ access: req.access, payload });
    res.status(data.deduplicated ? 200 : 201).json({
      success: true,
      message: data.deduplicated ? 'Duplicate assessment submission ignored.' : 'Assessment draft created.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

const listAssessments = async (req, res, next) => {
  try {
    const query = parse(listAssessmentsQuerySchema, req.query);
    const data = await assessmentService.listAssessments({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAssessmentById = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const query = parse(detailQuerySchema, req.query);
    const data = await assessmentService.getAssessmentById({
      access: req.access,
      assessmentId: id,
      includeAnswerKey: Boolean(query.includeAnswerKey),
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const payload = parse(updateAssessmentSchema, req.body);
    const assessment = await assessmentService.updateAssessment({ access: req.access, assessmentId: id, payload });
    res.status(200).json({ success: true, message: 'Assessment updated.', data: { assessment } });
  } catch (error) {
    next(error);
  }
};

const addQuestions = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const { items } = parse(addAssessmentQuestionsSchema, req.body);
    const data = await assessmentService.addQuestions({ access: req.access, assessmentId: id, items });
    res.status(200).json({ success: true, message: 'Questions added to assessment snapshot.', data });
  } catch (error) {
    next(error);
  }
};

const updateAssessmentQuestion = async (req, res, next) => {
  try {
    const { id, questionId } = parse(assessmentQuestionParamSchema, req.params);
    const payload = parse(updateAssessmentQuestionSchema, req.body);
    const data = await assessmentService.updateAssessmentQuestion({
      access: req.access,
      assessmentId: id,
      questionId,
      payload,
    });
    res.status(200).json({ success: true, message: 'Assessment question updated.', data });
  } catch (error) {
    next(error);
  }
};

const removeQuestion = async (req, res, next) => {
  try {
    const { id, questionId } = parse(assessmentQuestionParamSchema, req.params);
    const data = await assessmentService.removeQuestion({ access: req.access, assessmentId: id, questionId });
    res.status(200).json({ success: true, message: 'Question removed from assessment.', data });
  } catch (error) {
    next(error);
  }
};

const reorderQuestions = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const { orderedQuestionIds } = parse(reorderAssessmentQuestionsSchema, req.body);
    const data = await assessmentService.reorderQuestions({ access: req.access, assessmentId: id, orderedQuestionIds });
    res.status(200).json({ success: true, message: 'Assessment questions reordered.', data });
  } catch (error) {
    next(error);
  }
};

const sampleRandomPool = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const payload = parse(sampleRandomPoolSchema, req.body);
    const data = await assessmentService.sampleRandomPool({ access: req.access, assessmentId: id, payload });
    res.status(200).json({ success: true, message: 'Reproducible random pool questions added.', data });
  } catch (error) {
    next(error);
  }
};

const validateConfiguration = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const data = await assessmentService.validateConfiguration({ access: req.access, assessmentId: id });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createRevision = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const { title, copyQuestions } = parse(createRevisionSchema, req.body || {});
    const data = await assessmentService.createAssessmentRevision({
      access: req.access,
      assessmentId: id,
      title,
      copyQuestions,
    });
    res.status(201).json({ success: true, message: 'Assessment draft revision created.', data });
  } catch (error) {
    next(error);
  }
};

const publishAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const payload = parse(publishAssessmentSchema, req.body || {});
    const assessment = await assessmentService.publishAssessment({ access: req.access, assessmentId: id, payload });
    res.status(200).json({
      success: true,
      message: assessment.status === 'scheduled' ? 'Assessment scheduled for publication.' : 'Assessment published.',
      data: { assessment },
    });
  } catch (error) {
    next(error);
  }
};

const unpublishAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const assessment = await assessmentService.unpublishAssessment({ access: req.access, assessmentId: id });
    res.status(200).json({ success: true, message: 'Assessment returned to draft.', data: { assessment } });
  } catch (error) {
    next(error);
  }
};

const closeAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const assessment = await assessmentService.closeAssessment({ access: req.access, assessmentId: id });
    res.status(200).json({ success: true, message: 'Assessment closed.', data: { assessment } });
  } catch (error) {
    next(error);
  }
};

const archiveAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const assessment = await assessmentService.archiveAssessment({ access: req.access, assessmentId: id });
    res.status(200).json({ success: true, message: 'Assessment archived.', data: { assessment } });
  } catch (error) {
    next(error);
  }
};

const previewAssessment = async (req, res, next) => {
  try {
    const { id } = parse(assessmentIdParamSchema, req.params);
    const query = parse(detailQuerySchema, req.query);
    const data = await assessmentService.previewAssessment({
      access: req.access,
      assessmentId: id,
      includeAnswerKey: Boolean(query.includeAnswerKey),
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getSummary,
  getMetadata,
  createAssessment,
  listAssessments,
  getAssessmentById,
  updateAssessment,
  addQuestions,
  updateAssessmentQuestion,
  removeQuestion,
  reorderQuestions,
  sampleRandomPool,
  validateConfiguration,
  createRevision,
  publishAssessment,
  unpublishAssessment,
  closeAssessment,
  archiveAssessment,
  previewAssessment,
};
