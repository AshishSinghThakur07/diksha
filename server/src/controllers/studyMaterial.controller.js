// server/src/controllers/studyMaterial.controller.js
// HTTP request handlers for DIKSHA Study Material Management System (/api/study-materials, Module 22).

const studyMaterialService = require('../services/studyMaterial.service');
const {
  parse,
  materialIdParamSchema,
  subjectIdParamSchema,
  batchIdParamSchema,
  createMaterialSchema,
  updateMaterialSchema,
  listMaterialsQuerySchema,
} = require('../validators/studyMaterial.validator');

const getMetadata = async (req, res, next) => {
  try {
    const data = await studyMaterialService.getMetadata({
      access: req.access,
      institute: req.institute,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const createMaterial = async (req, res, next) => {
  try {
    const payload = parse(createMaterialSchema, req.body);
    const result = await studyMaterialService.createMaterial({
      access: req.access,
      payload,
    });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated ? 'Existing study material returned for duplicate request.' : 'Study material created.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listMaterials = async (req, res, next) => {
  try {
    const query = parse(listMaterialsQuerySchema, req.query);
    const data = await studyMaterialService.listMaterials({
      access: req.access,
      query,
      mode: 'all',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMyLibrary = async (req, res, next) => {
  try {
    const query = parse(listMaterialsQuerySchema, req.query);
    const data = await studyMaterialService.listMaterials({
      access: req.access,
      query,
      mode: 'my_library',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMyUploads = async (req, res, next) => {
  try {
    const query = parse(listMaterialsQuerySchema, req.query);
    const data = await studyMaterialService.listMaterials({
      access: req.access,
      query,
      mode: 'my_uploads',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getBySubject = async (req, res, next) => {
  try {
    const { subjectId } = parse(subjectIdParamSchema, req.params);
    const query = parse(listMaterialsQuerySchema, req.query);
    const data = await studyMaterialService.listMaterials({
      access: req.access,
      query: { ...query, subjectId },
      mode: 'all',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getByBatch = async (req, res, next) => {
  try {
    const { batchId } = parse(batchIdParamSchema, req.params);
    const query = parse(listMaterialsQuerySchema, req.query);
    const data = await studyMaterialService.listMaterials({
      access: req.access,
      query: { ...query, batchId },
      mode: 'all',
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getMaterialById = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const material = await studyMaterialService.getMaterialById({
      access: req.access,
      materialId: id,
    });
    res.status(200).json({ success: true, data: { material } });
  } catch (error) {
    next(error);
  }
};

const updateMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const payload = parse(updateMaterialSchema, req.body);
    const material = await studyMaterialService.updateMaterial({
      access: req.access,
      materialId: id,
      payload,
    });
    res.status(200).json({ success: true, message: 'Study material updated.', data: { material } });
  } catch (error) {
    next(error);
  }
};

const deleteMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const result = await studyMaterialService.softDeleteMaterial({
      access: req.access,
      materialId: id,
    });
    res.status(200).json({ success: true, message: 'Study material deleted.', data: result });
  } catch (error) {
    next(error);
  }
};

const getResourceAccess = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const data = await studyMaterialService.getAuthorizedResourceAccess({
      access: req.access,
      institute: req.institute,
      materialId: id,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  createMaterial,
  listMaterials,
  getMyLibrary,
  getMyUploads,
  getBySubject,
  getByBatch,
  getMaterialById,
  updateMaterial,
  deleteMaterial,
  getResourceAccess,
};
