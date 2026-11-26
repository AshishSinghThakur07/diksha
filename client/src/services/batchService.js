// client/src/services/batchService.js
// Batch API calls. The server is the authority: institute, role and branch scope come from the
// session cookie — nothing here sends (or could usefully forge) an institute id.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

/** @param {{ status?: string, branch?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listBatches = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/batches', { params: clean });
  return response.data.data; // { batches, pagination }
};

export const getBatch = async (batchId) => {
  const response = await api.get(`/batches/${encodeURIComponent(batchId)}`);
  return response.data.data.batch;
};

export const createBatch = async (payload) => {
  const response = await api.post('/batches', payload);
  return response.data.data.batch;
};

export const updateBatch = async (batchId, payload) => {
  const response = await api.patch(`/batches/${encodeURIComponent(batchId)}`, payload);
  return response.data.data.batch;
};

export const archiveBatch = async (batchId, reason = '') => {
  const response = await api.post(`/batches/${encodeURIComponent(batchId)}/archive`, reason ? { reason } : {});
  return response.data.data.batch;
};

// ─── Rosters ──────────────────────────────────────────────────────────────────
export const enrollStudent = async (batchId, studentId) => {
  const response = await api.post(`/batches/${encodeURIComponent(batchId)}/students`, { studentId });
  return response.data.data.batch;
};

export const removeStudentFromBatch = async (batchId, studentId) => {
  const response = await api.delete(`/batches/${encodeURIComponent(batchId)}/students/${encodeURIComponent(studentId)}`);
  return response.data.data.batch;
};

export const assignTutor = async (batchId, tutorId) => {
  const response = await api.post(`/batches/${encodeURIComponent(batchId)}/tutors`, { tutorId });
  return response.data.data.batch;
};

export const removeTutorFromBatch = async (batchId, tutorId) => {
  const response = await api.delete(`/batches/${encodeURIComponent(batchId)}/tutors/${encodeURIComponent(tutorId)}`);
  return response.data.data.batch;
};
