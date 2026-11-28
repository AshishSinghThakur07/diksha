// client/src/services/assessmentAttemptService.js
// Frontend REST API client for Student Assessment Attempt Runtime (/api/assessment-attempts, Module 30).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const listAvailableAssessmentsForAttempt = async (params = {}) => {
  const res = await api.get('/assessment-attempts/available', { params: cleanParams(params) });
  return res.data.data;
};

export const getAssessmentInstructionsForAttempt = async (assessmentId) => {
  const res = await api.get(`/assessment-attempts/assessments/${encodeURIComponent(assessmentId)}/instructions`);
  return res.data.data;
};

export const startOrResumeAssessmentAttempt = async (assessmentId, payload = {}) => {
  const res = await api.post(`/assessment-attempts/assessments/${encodeURIComponent(assessmentId)}/start`, payload);
  return res.data.data;
};

export const getAttemptBundleById = async (attemptId) => {
  const res = await api.get(`/assessment-attempts/${encodeURIComponent(attemptId)}`);
  return res.data.data;
};

export const resumeAssessmentAttempt = async (attemptId) => {
  const res = await api.get(`/assessment-attempts/${encodeURIComponent(attemptId)}/resume`);
  return res.data.data;
};

export const getAttemptResponsesState = async (attemptId) => {
  const res = await api.get(`/assessment-attempts/${encodeURIComponent(attemptId)}/responses`);
  return res.data.data;
};

export const getAttemptStatusSummary = async (attemptId) => {
  const res = await api.get(`/assessment-attempts/${encodeURIComponent(attemptId)}/status`);
  return res.data.data;
};

export const getAttemptTimerHeartbeat = async (attemptId) => {
  const res = await api.get(`/assessment-attempts/${encodeURIComponent(attemptId)}/timer`);
  return res.data.data;
};

export const saveAttemptQuestionResponse = async (attemptId, questionId, payload) => {
  const res = await api.put(
    `/assessment-attempts/${encodeURIComponent(attemptId)}/responses/${encodeURIComponent(questionId)}`,
    payload
  );
  return res.data.data;
};

export const batchSaveAttemptResponses = async (attemptId, payload) => {
  const res = await api.post(`/assessment-attempts/${encodeURIComponent(attemptId)}/responses/batch`, payload);
  return res.data.data;
};

export const markAttemptQuestionReview = async (attemptId, questionId, markedForReview) => {
  const res = await api.post(
    `/assessment-attempts/${encodeURIComponent(attemptId)}/questions/${encodeURIComponent(questionId)}/review`,
    { markedForReview }
  );
  return res.data.data;
};

export const submitAssessmentAttempt = async (attemptId, payload = {}) => {
  const res = await api.post(`/assessment-attempts/${encodeURIComponent(attemptId)}/submit`, payload);
  return res.data.data;
};
