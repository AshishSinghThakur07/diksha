// client/src/services/resultService.js
// Frontend REST API client for Result Management System (/api/results, Module 33).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const listResults = async (params = {}) => {
  const res = await api.get('/results', { params: cleanParams(params) });
  return res.data.data;
};

export const getResultSummary = async () => {
  const res = await api.get('/results/summary');
  return res.data.data;
};

export const getMyResults = async (params = {}) => {
  const res = await api.get('/results/my', { params: cleanParams(params) });
  return res.data.data;
};

export const getChildResults = async (studentId, params = {}) => {
  const res = await api.get(`/results/children/${encodeURIComponent(studentId)}`, { params: cleanParams(params) });
  return res.data.data;
};

export const getResultById = async (resultId) => {
  const res = await api.get(`/results/${encodeURIComponent(resultId)}`);
  return res.data.data.result;
};

export const getResultAuditHistory = async (resultId) => {
  const res = await api.get(`/results/${encodeURIComponent(resultId)}/audit-history`);
  return res.data.data;
};

export const consolidateAssessmentResults = async (assessmentId, options = {}) => {
  const res = await api.post(`/results/consolidate/assessment/${encodeURIComponent(assessmentId)}`, options);
  return res.data.data;
};

export const consolidateQuizResults = async (quizId, options = {}) => {
  const res = await api.post(`/results/consolidate/quiz/${encodeURIComponent(quizId)}`, options);
  return res.data.data;
};

export const consolidateTermResults = async (payload) => {
  const res = await api.post('/results/consolidate/term', payload);
  return res.data.data;
};

export const submitResultForReview = async (resultId, reason = '') => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/review`, { reason });
  return res.data.data.result;
};

export const returnResultToDraft = async (resultId, reason = '') => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/return-draft`, { reason });
  return res.data.data.result;
};

export const finalizeResult = async (resultId, reason = '') => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/finalize`, { reason });
  return res.data.data.result;
};

export const publishResult = async (resultId, reason = '') => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/publish`, { reason });
  return res.data.data.result;
};

export const unpublishResult = async (resultId, reason) => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/unpublish`, { reason });
  return res.data.data.result;
};

export const correctResult = async (resultId, payload) => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/correct`, payload);
  return res.data.data.result;
};

export const archiveResult = async (resultId, reason = '') => {
  const res = await api.post(`/results/${encodeURIComponent(resultId)}/archive`, { reason });
  return res.data.data.result;
};

export const bulkTransitionResults = async ({ resultIds, action, reason = '' }) => {
  const res = await api.post('/results/bulk-transition', { resultIds, action, reason });
  return res.data.data;
};

export const exportResultsFile = async (params = {}) => {
  const res = await api.get('/results/export', {
    params: cleanParams(params),
    responseType: 'blob',
  });
  return res.data;
};
