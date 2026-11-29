// client/src/services/quizService.js
// Frontend REST API client for Interactive Quiz System (/api/quizzes, Module 32).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== false)
  );

export const listQuizzes = async (params = {}) => {
  const res = await api.get('/quizzes', { params: cleanParams(params) });
  return res.data.data;
};

export const listAvailableQuizzes = async (params = {}) => {
  const res = await api.get('/quizzes/available', { params: cleanParams(params) });
  return res.data.data;
};

export const getQuizById = async (quizId, includeAnswerKey = false) => {
  const res = await api.get(`/quizzes/${encodeURIComponent(quizId)}`, {
    params: { includeAnswerKey },
  });
  return res.data.data;
};

export const getQuizDetails = async (quizId, params = {}) => {
  const res = await api.get(`/quizzes/${encodeURIComponent(quizId)}/details`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const createQuiz = async (payload) => {
  const res = await api.post('/quizzes', payload);
  return res.data.data.quiz;
};

export const updateQuiz = async (quizId, payload) => {
  const res = await api.patch(`/quizzes/${encodeURIComponent(quizId)}`, payload);
  return res.data.data.quiz;
};

export const selectQuizQuestions = async (quizId, items, replaceExisting = false) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/questions`, {
    items,
    replaceExisting,
  });
  return res.data.data.quiz;
};

export const removeQuizQuestion = async (quizId, questionId) => {
  const res = await api.delete(
    `/quizzes/${encodeURIComponent(quizId)}/questions/${encodeURIComponent(questionId)}`
  );
  return res.data.data.quiz;
};

export const sampleQuizPool = async (quizId, payload) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/sample-pool`, payload);
  return res.data.data;
};

export const createSelfPracticeQuiz = async (payload) => {
  const res = await api.post('/quizzes/self-practice', payload);
  return res.data.data.quiz;
};

export const publishQuiz = async (quizId) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/publish`, {});
  return res.data.data.quiz;
};

export const closeQuiz = async (quizId) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/close`, {});
  return res.data.data.quiz;
};

export const archiveQuiz = async (quizId) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/archive`, {});
  return res.data.data.quiz;
};

export const getQuizOverview = async (quizId, params = {}) => {
  const res = await api.get(`/quizzes/${encodeURIComponent(quizId)}/overview`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const startOrResumeQuizAttempt = async (quizId, payload = {}) => {
  const res = await api.post(`/quizzes/${encodeURIComponent(quizId)}/start`, payload);
  return res.data.data;
};

export const saveQuizAttemptResponses = async (quizId, attemptId, payload) => {
  const res = await api.put(
    `/quizzes/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(attemptId)}/responses`,
    payload
  );
  return res.data.data;
};

export const submitQuizAttempt = async (quizId, attemptId, payload = {}) => {
  const res = await api.post(
    `/quizzes/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(attemptId)}/submit`,
    payload
  );
  return res.data.data;
};

export const getQuizAttemptResult = async (quizId, attemptId) => {
  const res = await api.get(
    `/quizzes/${encodeURIComponent(quizId)}/attempts/${encodeURIComponent(attemptId)}/result`
  );
  return res.data.data;
};
