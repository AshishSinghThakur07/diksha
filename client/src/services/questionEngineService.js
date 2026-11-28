// client/src/services/questionEngineService.js
// Frontend REST client for Unified Polymorphic Question Engine endpoints (/api/question-engine, Module 28).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

export const getQuestionEngineMetadata = async () => {
  const res = await api.get('/question-engine/metadata');
  return res.data.data;
};

export const deliverUnifiedQuestions = async (payload) => {
  const res = await api.post('/question-engine/delivery', payload);
  return res.data.data;
};

export const validateUnifiedResponse = async (payload) => {
  const res = await api.post('/question-engine/validate', payload);
  return res.data.data;
};

export const evaluateUnifiedResponses = async (payload) => {
  const res = await api.post('/question-engine/evaluate', payload);
  return res.data.data;
};

export const manualGradePreview = async (payload) => {
  const res = await api.post('/question-engine/manual-grade-preview', payload);
  return res.data.data;
};
