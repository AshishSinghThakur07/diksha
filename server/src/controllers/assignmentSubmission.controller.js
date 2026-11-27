// server/src/controllers/assignmentSubmission.controller.js
// HTTP request handlers for student assignment submissions and history (Module 24).

const submissionService = require('../services/assignmentSubmission.service');
const {
  parse,
  assignmentIdParamSchema,
  submissionIdParamSchema,
  createSubmissionSchema,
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

module.exports = {
  submitAssignment,
  resubmitAssignment,
  getMySubmission,
  getMySubmissionHistory,
};
