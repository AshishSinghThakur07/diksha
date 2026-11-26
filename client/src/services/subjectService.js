// client/src/services/subjectService.js
// Subject API calls. Mirrors courseService.js.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

export const listSubjects = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/subjects', { params: clean });
  return response.data.data; // { subjects, pagination }
};

export const getSubject = async (subjectId) => {
  const response = await api.get(`/subjects/${encodeURIComponent(subjectId)}`);
  return response.data.data.subject;
};

export const createSubject = async (payload) => {
  const response = await api.post('/subjects', payload);
  return response.data.data.subject;
};

export const updateSubject = async (subjectId, payload) => {
  const response = await api.patch(`/subjects/${encodeURIComponent(subjectId)}`, payload);
  return response.data.data.subject;
};

export const archiveSubject = async (subjectId, reason = '') => {
  const response = await api.post(`/subjects/${encodeURIComponent(subjectId)}/archive`, reason ? { reason } : {});
  return response.data.data.subject;
};

export const restoreSubject = async (subjectId) => {
  const response = await api.post(`/subjects/${encodeURIComponent(subjectId)}/restore`, {});
  return response.data.data.subject;
};
