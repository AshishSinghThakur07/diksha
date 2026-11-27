// server/src/controllers/studyMaterial.controller.js
// HTTP request handlers for DIKSHA Study Material Management System (/api/study-materials, Module 22).

const studyMaterialService = require('../services/studyMaterial.service');
const learningService = require('../services/studyMaterialLearning.service');
const {
  parse,
  materialIdParamSchema,
  subjectIdParamSchema,
  batchIdParamSchema,
  createMaterialSchema,
  updateMaterialSchema,
  publishMaterialSchema,
  categoriesUpdateSchema,
  listMaterialsQuerySchema,
  listLearningQuerySchema,
  offlineRevalidateSchema,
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
    const [enriched] = await learningService.attachUserLearningFlags(
      req.access.instituteId,
      req.access.userId,
      [material]
    );
    res.status(200).json({ success: true, data: { material: enriched || material } });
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

const publishMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const payload = parse(publishMaterialSchema, req.body || {});
    const material = await studyMaterialService.publishMaterial({
      access: req.access,
      materialId: id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: material.status === 'scheduled' ? 'Study material scheduled for publication.' : 'Study material published.',
      data: { material },
    });
  } catch (error) {
    next(error);
  }
};

const unpublishMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const material = await studyMaterialService.unpublishMaterial({
      access: req.access,
      materialId: id,
    });
    res.status(200).json({ success: true, message: 'Study material moved to draft.', data: { material } });
  } catch (error) {
    next(error);
  }
};

const archiveMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const material = await studyMaterialService.archiveMaterial({
      access: req.access,
      materialId: id,
    });
    res.status(200).json({ success: true, message: 'Study material archived.', data: { material } });
  } catch (error) {
    next(error);
  }
};

const restoreMaterial = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const material = await studyMaterialService.restoreMaterial({
      access: req.access,
      materialId: id,
    });
    res.status(200).json({ success: true, message: 'Study material restored to draft.', data: { material } });
  } catch (error) {
    next(error);
  }
};

const updateCategories = async (req, res, next) => {
  try {
    const { categories } = parse(categoriesUpdateSchema, req.body);
    const updated = await studyMaterialService.updateCategories({
      access: req.access,
      categories,
    });
    res.status(200).json({
      success: true,
      message: 'Study material categories updated.',
      data: { categories: updated },
    });
  } catch (error) {
    next(error);
  }
};

// ─── Module 23 Learning Experience Handlers ───────────────────────────────────

const getLearningDashboard = async (req, res, next) => {
  try {
    const data = await learningService.getLearningDashboard({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getSubjectsSummary = async (req, res, next) => {
  try {
    const data = await learningService.getSubjectsSummary({ access: req.access });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listBookmarks = async (req, res, next) => {
  try {
    const query = parse(listLearningQuerySchema, req.query);
    const data = await learningService.listBookmarks({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const addBookmark = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const data = await learningService.addBookmark({ access: req.access, materialId: id });
    res.status(200).json({ success: true, message: 'Material bookmarked.', data });
  } catch (error) {
    next(error);
  }
};

const removeBookmark = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const data = await learningService.removeBookmark({ access: req.access, materialId: id });
    res.status(200).json({ success: true, message: 'Bookmark removed.', data });
  } catch (error) {
    next(error);
  }
};

const listRecentMaterials = async (req, res, next) => {
  try {
    const query = parse(listLearningQuerySchema, req.query);
    const data = await learningService.listRecentMaterials({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const recordMaterialAccess = async (req, res, next) => {
  try {
    const { id } = parse(materialIdParamSchema, req.params);
    const data = await learningService.recordAccess({ access: req.access, materialId: id });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const listOfflineEligible = async (req, res, next) => {
  try {
    const query = parse(listLearningQuerySchema, req.query);
    const data = await learningService.listOfflineEligible({ access: req.access, query });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const revalidateOfflineMaterials = async (req, res, next) => {
  try {
    const { items } = parse(offlineRevalidateSchema, req.body || {});
    const data = await learningService.revalidateOfflineMaterials({ access: req.access, items });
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
  publishMaterial,
  unpublishMaterial,
  archiveMaterial,
  restoreMaterial,
  updateCategories,
  getLearningDashboard,
  getSubjectsSummary,
  listBookmarks,
  addBookmark,
  removeBookmark,
  listRecentMaterials,
  recordMaterialAccess,
  listOfflineEligible,
  revalidateOfflineMaterials,
};
