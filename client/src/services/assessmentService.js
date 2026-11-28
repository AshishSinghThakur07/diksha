// client/src/services/assessmentService.js
// Frontend REST API client for /api/assessments (Module 29).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const getAssessmentMeta = async () => {
  const res = await api.get('/assessments/meta');
  return res.data.data;
};

export const getAssessmentSummary = async (params = {}) => {
  const res = await api.get('/assessments/summary', { params: cleanParams(params) });
  return res.data.data;
};

export const listAssessments = async (params = {}) => {
  const res = await api.get('/assessments', { params: cleanParams(params) });
  return res.data.data;
};

export const getAssessmentById = async (id, includeAnswerKey = false) => {
  const res = await api.get(`/assessments/${encodeURIComponent(id)}`, {
    params: { includeAnswerKey },
  });
  return res.data.data;
};

export const createAssessment = async (payload) => {
  const res = await api.post('/assessments', payload);
  return res.data.data;
};

export const updateAssessment = async (id, payload) => {
  const res = await api.patch(`/assessments/${encodeURIComponent(id)}`, payload);
  return res.data.data.assessment;
};

export const addAssessmentQuestions = async (id, items) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/questions`, { items });
  return res.data.data;
};

export const updateAssessmentQuestionItem = async (id, questionId, payload) => {
  const res = await api.patch(
    `/assessments/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}`,
    payload
  );
  return res.data.data;
};

export const removeAssessmentQuestion = async (id, questionId) => {
  const res = await api.delete(
    `/assessments/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}`
  );
  return res.data.data;
};

export const reorderAssessmentQuestions = async (id, orderedQuestionIds) => {
  const res = await api.patch(`/assessments/${encodeURIComponent(id)}/questions/reorder`, {
    orderedQuestionIds,
  });
  return res.data.data;
};

export const sampleAssessmentPool = async (id, payload) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/sample-pool`, payload);
  return res.data.data;
};

export const validateAssessmentConfig = async (id) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/validate-config`, {});
  return res.data.data;
};

export const createAssessmentRevision = async (id, payload = {}) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/revision`, payload);
  return res.data.data;
};

export const publishAssessment = async (id, payload = {}) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/publish`, payload);
  return res.data.data.assessment;
};

export const unpublishAssessment = async (id) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/unpublish`, {});
  return res.data.data.assessment;
};

export const closeAssessment = async (id) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/close`, {});
  return res.data.data.assessment;
};

export const archiveAssessment = async (id) => {
  const res = await api.post(`/assessments/${encodeURIComponent(id)}/archive`, {});
  return res.data.data.assessment;
};

export const previewAssessment = async (id, includeAnswerKey = false) => {
  const res = await api.get(`/assessments/${encodeURIComponent(id)}/preview`, {
    params: { includeAnswerKey },
  });
  return res.data.data;
};
