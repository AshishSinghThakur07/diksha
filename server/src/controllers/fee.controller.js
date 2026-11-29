// server/src/controllers/fee.controller.js
// Express REST Controller for Institute Fee Management (/api/fees, Module 36).

const {
  parse,
  idParamSchema,
  studentIdParamSchema,
  createFeeStructureSchema,
  updateFeeStructureSchema,
  listFeeStructuresQuerySchema,
  assignStudentFeeSchema,
  bulkFeeScopeSchema,
  listStudentFeesQuerySchema,
  updateStudentFeeMetadataSchema,
  cancelStudentFeeSchema,
  listInstallmentsQuerySchema,
  replaceInstallmentsSchema,
  updateInstallmentDueDateSchema,
  requestConcessionSchema,
  rejectAdjustmentSchema,
  waiveLateFeeSchema,
  listAdjustmentsQuerySchema,
} = require('../validators/fee.validator');
const { FEE_STRUCTURE_STATUSES } = require('../models/FeeStructure');
const structureSvc = require('../services/fees/feeStructure.service');
const assignmentSvc = require('../services/fees/studentFeeAssignment.service');
const installmentSvc = require('../services/fees/feeInstallment.service');
const adjustmentSvc = require('../services/fees/feeAdjustment.service');
const portalSvc = require('../services/fees/studentFeePortal.service');

const createFeeStructure = async (req, res, next) => {
  try {
    const rawBody = parse(createFeeStructureSchema, req.body || {});
    const data = await structureSvc.createFeeStructure({ access: req.access, rawBody });
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listFeeStructures = async (req, res, next) => {
  try {
    const query = parse(listFeeStructuresQuerySchema, req.query || {});
    const data = await structureSvc.listFeeStructures({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getFeeStructureById = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await structureSvc.getFeeStructureById({ access: req.access, structureId: id });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateFeeStructure = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const rawBody = parse(updateFeeStructureSchema, req.body || {});
    const data = await structureSvc.updateFeeStructure({ access: req.access, structureId: id, rawBody });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const activateFeeStructure = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await structureSvc.transitionFeeStructureStatus({
      access: req.access,
      structureId: id,
      targetStatus: FEE_STRUCTURE_STATUSES.ACTIVE,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const deactivateFeeStructure = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await structureSvc.transitionFeeStructureStatus({
      access: req.access,
      structureId: id,
      targetStatus: FEE_STRUCTURE_STATUSES.INACTIVE,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const archiveFeeStructure = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await structureSvc.transitionFeeStructureStatus({
      access: req.access,
      structureId: id,
      targetStatus: FEE_STRUCTURE_STATUSES.ARCHIVED,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const assignStudentFee = async (req, res, next) => {
  try {
    const rawBody = parse(assignStudentFeeSchema, req.body || {});
    const data = await assignmentSvc.assignStudentFee({ access: req.access, rawBody });
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const previewBulkAssignment = async (req, res, next) => {
  try {
    const rawBody = parse(bulkFeeScopeSchema, req.body || {});
    const data = await assignmentSvc.previewBulkFeeAssignment({ access: req.access, rawBody });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const bulkAssignFees = async (req, res, next) => {
  try {
    const rawBody = parse(bulkFeeScopeSchema, req.body || {});
    const data = await assignmentSvc.bulkAssignStudentFees({ access: req.access, rawBody });
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listStudentFees = async (req, res, next) => {
  try {
    const query = parse(listStudentFeesQuerySchema, req.query || {});
    const data = await assignmentSvc.listStudentFees({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStudentFeeById = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await assignmentSvc.getStudentFeeDetails({ access: req.access, studentFeeId: id });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getStudentFeeSummary = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const data = await assignmentSvc.getStudentFeeSummary({ access: req.access, studentId });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateStudentFeeMetadata = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const rawBody = parse(updateStudentFeeMetadataSchema, req.body || {});
    const data = await assignmentSvc.updateStudentFeeMetadata({ access: req.access, studentFeeId: id, rawBody });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const cancelStudentFee = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const { reason } = parse(cancelStudentFeeSchema, req.body || {});
    const data = await assignmentSvc.cancelStudentFee({ access: req.access, studentFeeId: id, reason });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listInstallments = async (req, res, next) => {
  try {
    const query = parse(listInstallmentsQuerySchema, req.query || {});
    const data = await installmentSvc.listInstallments({ access: req.access, query, mode: 'all' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listOverdueInstallments = async (req, res, next) => {
  try {
    const query = parse(listInstallmentsQuerySchema, req.query || {});
    const data = await installmentSvc.listInstallments({ access: req.access, query, mode: 'overdue' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listUpcomingInstallments = async (req, res, next) => {
  try {
    const query = parse(listInstallmentsQuerySchema, req.query || {});
    const data = await installmentSvc.listInstallments({ access: req.access, query, mode: 'upcoming' });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const replaceStudentFeeInstallments = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const { installments } = parse(replaceInstallmentsSchema, req.body || {});
    const data = await installmentSvc.replaceStudentFeeInstallments({
      access: req.access,
      studentFeeId: id,
      installmentsInput: installments,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const updateInstallmentDueDate = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const { dueDate } = parse(updateInstallmentDueDateSchema, req.body || {});
    const data = await installmentSvc.updateInstallmentDueDate({
      access: req.access,
      installmentId: id,
      dueDate,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const requestConcession = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const rawBody = parse(requestConcessionSchema, req.body || {});
    const data = await adjustmentSvc.requestConcession({
      access: req.access,
      studentFeeId: id,
      rawBody,
    });
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const approveConcession = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await adjustmentSvc.approveConcession({
      access: req.access,
      adjustmentId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const rejectConcession = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const { reason } = parse(rejectAdjustmentSchema, req.body || {});
    const data = await adjustmentSvc.rejectConcession({
      access: req.access,
      adjustmentId: id,
      reason,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listAdjustments = async (req, res, next) => {
  try {
    const query = parse(listAdjustmentsQuerySchema, req.query || {});
    const data = await adjustmentSvc.listFeeAdjustments({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listFeeAdjustmentHistory = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const query = parse(listAdjustmentsQuerySchema, req.query || {});
    const data = await adjustmentSvc.listFeeAdjustments({
      access: req.access,
      query,
      studentFeeId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const evaluateInstallmentLateFee = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const data = await adjustmentSvc.triggerLateFeeEvaluationForInstallment({
      access: req.access,
      installmentId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const evaluateBatchLateFees = async (req, res, next) => {
  try {
    const data = await adjustmentSvc.evaluateBatchLateFeesForInstitute({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const waiveInstallmentLateFee = async (req, res, next) => {
  try {
    const { id } = parse(idParamSchema, req.params);
    const rawBody = parse(waiveLateFeeSchema, req.body || {});
    const data = await adjustmentSvc.waiveInstallmentLateFee({
      access: req.access,
      installmentId: id,
      rawBody,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMyFees = async (req, res, next) => {
  try {
    const data = await portalSvc.getMyStudentFeeDashboard({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getChildFees = async (req, res, next) => {
  try {
    const { studentId } = parse(studentIdParamSchema, req.params);
    const data = await portalSvc.getChildStudentFeeDashboard({
      access: req.access,
      studentId,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createFeeStructure,
  listFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  activateFeeStructure,
  deactivateFeeStructure,
  archiveFeeStructure,
  assignStudentFee,
  previewBulkAssignment,
  bulkAssignFees,
  listStudentFees,
  getStudentFeeById,
  getStudentFeeSummary,
  updateStudentFeeMetadata,
  cancelStudentFee,
  listInstallments,
  listOverdueInstallments,
  listUpcomingInstallments,
  replaceStudentFeeInstallments,
  updateInstallmentDueDate,
  requestConcession,
  approveConcession,
  rejectConcession,
  listAdjustments,
  listFeeAdjustmentHistory,
  evaluateInstallmentLateFee,
  evaluateBatchLateFees,
  waiveInstallmentLateFee,
  getMyFees,
  getChildFees,
};
