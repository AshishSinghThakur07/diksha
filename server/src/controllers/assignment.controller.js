// server/src/controllers/assignment.controller.js
// HTTP request handlers for DIKSHA Assignment Management System (/api/assignments, Module 24).

const assignmentService = require('../services/assignment.service');
const {
  parse,
  assignmentIdParamSchema,
  createAssignmentSchema,
  updateAssignmentSchema,
  publishAssignmentSchema,
  listAssignmentsQuerySchema,
  studentAssignmentsQuerySchema,
  parentAssignmentsQuerySchema,
} = require('../validators/assignment.validator');

const getMetadata = async (req, res, next) => {
  try {
    const data = await assignmentService.getMetadata({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createAssignment = async (req, res, next) => {
  try {
    const payload = parse(createAssignmentSchema, req.body);
    const result = await assignmentService.createAssignment({
      access: req.access,
      payload,
    });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated
        ? 'Existing assignment returned for duplicate request.'
        : 'Assignment created.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listAssignments = async (req, res, next) => {
  try {
    const query = parse(listAssignmentsQuerySchema, req.query);
    const data = await assignmentService.listAssignments({
      access: req.access,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStudentAssignments = async (req, res, next) => {
  try {
    const query = parse(studentAssignmentsQuerySchema, req.query);
    const data = await assignmentService.getStudentAssignments({
      access: req.access,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getParentStudentAssignments = async (req, res, next) => {
  try {
    const query = parse(parentAssignmentsQuerySchema, req.query);
    const data = await assignmentService.getParentStudentAssignments({
      access: req.access,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getAssignmentById = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const assignment = await assignmentService.getAssignmentById({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({ success: true, data: { assignment } });
  } catch (error) {
    next(error);
  }
};

const updateAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const payload = parse(updateAssignmentSchema, req.body);
    const assignment = await assignmentService.updateAssignment({
      access: req.access,
      assignmentId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Assignment updated.',
      data: { assignment },
    });
  } catch (error) {
    next(error);
  }
};

const publishAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const payload = parse(publishAssignmentSchema, req.body || {});
    const assignment = await assignmentService.publishAssignment({
      access: req.access,
      assignmentId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: assignment.status === 'scheduled' ? 'Assignment scheduled.' : 'Assignment published.',
      data: { assignment },
    });
  } catch (error) {
    next(error);
  }
};

const closeAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const assignment = await assignmentService.closeAssignment({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Assignment closed for new submissions.',
      data: { assignment },
    });
  } catch (error) {
    next(error);
  }
};

const archiveAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const assignment = await assignmentService.archiveAssignment({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Assignment archived.',
      data: { assignment },
    });
  } catch (error) {
    next(error);
  }
};

const deleteAssignment = async (req, res, next) => {
  try {
    const { id } = parse(assignmentIdParamSchema, req.params);
    const data = await assignmentService.deleteAssignment({
      access: req.access,
      assignmentId: id,
    });
    res.status(200).json({
      success: true,
      message: 'Assignment deleted.',
      data,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  createAssignment,
  listAssignments,
  getStudentAssignments,
  getParentStudentAssignments,
  getAssignmentById,
  updateAssignment,
  publishAssignment,
  closeAssignment,
  archiveAssignment,
  deleteAssignment,
};
