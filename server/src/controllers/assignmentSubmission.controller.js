// server/src/controllers/assignmentSubmission.controller.js
// HTTP request handlers for student assignment submissions and history (Module 24).

const submissionService = require('../services/assignmentSubmission.service');
const {
  parse,
  assignmentIdParamSchema,
  submissionIdParamSchema,
  createSubmissionSchema,
  evaluateSubmissionSchema,
  requestResubmissionSchema,
  listSubmissionsQuerySchema,
} = require('../validators/assignment.validator');

const submitAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const payload = parse(createSubmissionSchema, req.body);
    const result = await submissionService.submitAssignment({
      access: req.access,
      assignmentId: id,
      payload,
    });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated ? 'Existing submission returned for duplicate request.' : 'Assignment submitted.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const resubmitAssignment = async (req, res, next) => {
  try {
    const { id } = parse(submissionIdParamSchema, req.params);
    const payload = parse(createSubmissionSchema, req.body);
    const result = await submissionService.resubmitAssignment({
      access: req.access,
      submissionId: id,
      payload,
    });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated ? 'Existing resubmission returned for duplicate request.' : 'Assignment resubmitted.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const getMySubmission = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const data = await submissionService.getMySubmission({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMySubmissionHistory = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const data = await submissionService.getMySubmissionHistory({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listAssignmentSubmissions = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const query = parse(listSubmissionsQuerySchema, req.query);
    const data = await submissionService.listAssignmentSubmissions({
      access: req.access,
      assignmentId: id,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getSubmissionById = async (req, res, next) => {
  try {
    const { id } = parse(submissionIdParamSchema, req.params);
    const data = await submissionService.getSubmissionById({
      access: req.access,
      submissionId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const evaluateSubmission = async (req, res, next) => {
  try {
    const { id } = parse(submissionIdParamSchema, req.params);
    const payload = parse(evaluateSubmissionSchema, req.body);
    const submission = await submissionService.evaluateSubmission({
      access: req.access,
      submissionId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Submission evaluated.',
      data: { submission },
    });
  } catch (error) {
    next(error);
  }
};

const updateEvaluation = async (req, res, next) => {
  try {
    const { id } = parse(submissionIdParamSchema, req.params);
    const payload = parse(evaluateSubmissionSchema, req.body);
    const submission = await submissionService.updateEvaluation({
      access: req.access,
      submissionId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Evaluation updated.',
      data: { submission },
    });
  } catch (error) {
    next(error);
  }
};

const requestResubmission = async (req, res, next) => {
  try {
    const { id } = parse(submissionIdParamSchema, req.params);
    const payload = parse(requestResubmissionSchema, req.body);
    const submission = await submissionService.requestResubmission({
      access: req.access,
      submissionId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Resubmission requested.',
      data: { submission },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  submitAssignment,
  resubmitAssignment,
  getMySubmission,
  getMySubmissionHistory,
  listAssignmentSubmissions,
  getSubmissionById,
  evaluateSubmission,
  updateEvaluation,
  requestResubmission,
};
