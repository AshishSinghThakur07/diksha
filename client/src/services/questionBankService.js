// client/src/services/questionBankService.js
// Frontend REST API client for /api/questions & /api/question-banks (Module 26).

import api from './api';
import { describeError } from '../utils/describeError';
import { downloadFile, fetchFilePreviewSource } from './fileService';

export { describeError, downloadFile, fetchFilePreviewSource };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const getQuestionBankMeta = async () => {
  const res = await api.get('/questions/meta');
  return res.data.data;
};

export const getQuestionSummary = async (params = {}) => {
  const res = await api.get('/questions/summary', { params: cleanParams(params) });
  return res.data.data;
};

export const listQuestions = async (params = {}) => {
  const res = await api.get('/questions', { params: cleanParams(params) });
  return res.data.data;
};

export const getQuestionById = async (id, params = {}) => {
  const res = await api.get(`/questions/${encodeURIComponent(id)}`, {
    params: cleanParams(params),
  });
  return res.data.data.question;
};

export const previewQuestion = async (id, includeAnswerKey = false) => {
  const res = await api.get(`/questions/${encodeURIComponent(id)}/preview`, {
    params: { includeAnswerKey },
  });
  return res.data.data;
};

export const checkQuestionDuplicate = async (payload) => {
  const res = await api.post('/questions/check-duplicate', payload);
  return res.data.data;
};

export const createQuestion = async (payload) => {
  const res = await api.post('/questions', payload);
  return res.data.data;
};

export const updateQuestion = async (id, payload) => {
  const res = await api.patch(`/questions/${encodeURIComponent(id)}`, payload);
  return res.data.data.question;
};

export const archiveQuestion = async (id) => {
  const res = await api.post(`/questions/${encodeURIComponent(id)}/archive`, {});
  return res.data.data.question;
};

export const restoreQuestion = async (id) => {
  const res = await api.post(`/questions/${encodeURIComponent(id)}/restore`, {});
  return res.data.data.question;
};

export const listQuestionVersions = async (id) => {
  const res = await api.get(`/questions/${encodeURIComponent(id)}/versions`);
  return res.data.data;
};

export const getQuestionVersionSnapshot = async (id, version, includeAnswerKey = true) => {
  const res = await api.get(`/questions/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}`, {
    params: { includeAnswerKey },
  });
  return res.data.data.versionRecord;
};

export const restoreQuestionVersion = async (id, version, changeNote) => {
  const res = await api.post(`/questions/${encodeURIComponent(id)}/versions/${encodeURIComponent(version)}/restore`, {
    changeNote,
  });
  return res.data.data.question;
};

export const bulkImportQuestions = async (payload) => {
  const res = await api.post('/questions/import', payload, { timeout: 60_000 });
  return res.data.data;
};

export const bulkImportQuestionsFile = async (formData) => {
  const res = await api.post('/questions/import-file', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60_000,
  });
  return res.data.data;
};

export const exportQuestionsFile = async (params = {}) => {
  const cleaned = cleanParams(params);
  const format = cleaned.format === 'csv' ? 'csv' : 'json';
  const res = await api.get('/questions/export', {
    params: cleaned,
    responseType: 'blob',
    timeout: 60_000,
  });

  const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: format === 'csv' ? 'text/csv' : 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `diksha-question-bank-${new Date().toISOString().slice(0, 10)}.${format}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

// ─── Collections / Question Banks ────────────────────────────────────────────

export const listQuestionBanks = async (params = {}) => {
  const res = await api.get('/question-banks', { params: cleanParams(params) });
  return res.data.data;
};

export const getQuestionBankById = async (id, params = {}) => {
  const res = await api.get(`/question-banks/${encodeURIComponent(id)}`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const createQuestionBank = async (payload) => {
  const res = await api.post('/question-banks', payload);
  return res.data.data;
};

export const updateQuestionBank = async (id, payload) => {
  const res = await api.patch(`/question-banks/${encodeURIComponent(id)}`, payload);
  return res.data.data.questionBank;
};

export const archiveQuestionBank = async (id) => {
  const res = await api.post(`/question-banks/${encodeURIComponent(id)}/archive`, {});
  return res.data.data.questionBank;
};

export const restoreQuestionBank = async (id) => {
  const res = await api.post(`/question-banks/${encodeURIComponent(id)}/restore`, {});
  return res.data.data.questionBank;
};

export const addQuestionsToBank = async (bankId, questionIds) => {
  const res = await api.post(`/question-banks/${encodeURIComponent(bankId)}/questions`, { questionIds });
  return res.data.data;
};

export const removeQuestionFromBank = async (bankId, questionId) => {
  const res = await api.delete(`/question-banks/${encodeURIComponent(bankId)}/questions/${encodeURIComponent(questionId)}`);
  return res.data.data;
};

export const reorderBankQuestions = async (bankId, orderedQuestionIds) => {
  const res = await api.patch(`/question-banks/${encodeURIComponent(bankId)}/questions/reorder`, {
    orderedQuestionIds,
  });
  return res.data.data;
};
