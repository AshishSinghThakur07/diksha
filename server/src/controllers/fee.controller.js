// server/src/controllers/fee.controller.js
// Express REST Controller for Institute Fee Management (/api/fees, Module 36).

const {
  parse,
  idParamSchema,
  createFeeStructureSchema,
  updateFeeStructureSchema,
  listFeeStructuresQuerySchema,
} = require('../validators/fee.validator');
const { FEE_STRUCTURE_STATUSES } = require('../models/FeeStructure');
const structureSvc = require('../services/fees/feeStructure.service');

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

module.exports = {
  createFeeStructure,
  listFeeStructures,
  getFeeStructureById,
  updateFeeStructure,
  activateFeeStructure,
  deactivateFeeStructure,
  archiveFeeStructure,
};
