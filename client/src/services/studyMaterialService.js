// client/src/services/studyMaterialService.js
// Frontend REST API client for /api/study-materials (Module 22).

import api from './api';
import { describeError } from '../utils/describeError';
import { downloadFile } from './fileService';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const getStudyMaterialMeta = async () => {
  const res = await api.get('/study-materials/meta');
  return res.data.data;
};

export const updateStudyMaterialCategories = async (categories) => {
  const res = await api.patch('/study-materials/categories', { categories });
  return res.data.data.categories;
};

export const listStudyMaterials = async (params = {}) => {
  const res = await api.get('/study-materials', { params: cleanParams(params) });
  return res.data.data;
};

export const getMyStudyLibrary = async (params = {}) => {
  const res = await api.get('/study-materials/my-library', { params: cleanParams(params) });
  return res.data.data;
};

export const getMyStudyUploads = async (params = {}) => {
  const res = await api.get('/study-materials/my-uploads', { params: cleanParams(params) });
  return res.data.data;
};

export const getStudyMaterialsBySubject = async (subjectId, params = {}) => {
  const res = await api.get(`/study-materials/subjects/${encodeURIComponent(subjectId)}`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const getStudyMaterialsByBatch = async (batchId, params = {}) => {
  const res = await api.get(`/study-materials/batches/${encodeURIComponent(batchId)}`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const getStudyMaterialById = async (id) => {
  const res = await api.get(`/study-materials/${encodeURIComponent(id)}`);
  return res.data.data.material;
};

export const createStudyMaterial = async (payload) => {
  const res = await api.post('/study-materials', payload);
  return res.data.data;
};

export const updateStudyMaterial = async (id, payload) => {
  const res = await api.patch(`/study-materials/${encodeURIComponent(id)}`, payload);
  return res.data.data.material;
};

export const deleteStudyMaterial = async (id) => {
  const res = await api.delete(`/study-materials/${encodeURIComponent(id)}`);
  return res.data.data;
};

export const publishStudyMaterial = async (id, payload = {}) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(id)}/publish`, payload);
  return res.data.data.material;
};

export const unpublishStudyMaterial = async (id) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(id)}/unpublish`, {});
  return res.data.data.material;
};

export const archiveStudyMaterial = async (id) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(id)}/archive`, {});
  return res.data.data.material;
};

export const restoreStudyMaterial = async (id) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(id)}/restore`, {});
  return res.data.data.material;
};

export const getStudyMaterialResourceAccess = async (id) => {
  const res = await api.get(`/study-materials/${encodeURIComponent(id)}/access`);
  return res.data.data;
};

export const downloadStudyMaterialResource = async (material) => {
  const access = await getStudyMaterialResourceAccess(material._id);
  if (access.materialType === 'file' && material.file?.id) {
    await downloadFile(material.file.id, material.file.originalName || material.title || 'study-material');
    return access;
  }
  if (access.externalUrl) {
    window.open(access.externalUrl, '_blank', 'noopener,noreferrer');
  }
  return access;
};

// ─── Module 23 Learning Experience Endpoints ─────────────────────────────────

export const getLearningDashboard = async () => {
  const res = await api.get('/study-materials/learning-dashboard');
  return res.data.data;
};

export const getSubjectsSummary = async () => {
  const res = await api.get('/study-materials/subjects-summary');
  return res.data.data;
};

export const listBookmarks = async (params = {}) => {
  const res = await api.get('/study-materials/bookmarks', { params: cleanParams(params) });
  return res.data.data;
};

export const addBookmark = async (materialId) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(materialId)}/bookmark`, {});
  return res.data.data;
};

export const removeBookmark = async (materialId) => {
  const res = await api.delete(`/study-materials/${encodeURIComponent(materialId)}/bookmark`);
  return res.data.data;
};

export const listRecentMaterials = async (params = {}) => {
  const res = await api.get('/study-materials/recent', { params: cleanParams(params) });
  return res.data.data;
};

export const recordMaterialAccess = async (materialId) => {
  const res = await api.post(`/study-materials/${encodeURIComponent(materialId)}/access`, {});
  return res.data.data;
};

export const listOfflineEligibleMaterials = async (params = {}) => {
  const res = await api.get('/study-materials/offline-eligible', { params: cleanParams(params) });
  return res.data.data;
};

export const revalidateOfflineMaterials = async (items = []) => {
  const res = await api.post('/study-materials/offline-revalidate', { items });
  return res.data.data.results || [];
};
