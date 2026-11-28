// client/src/services/mcqEngineService.js
// Frontend REST API client for /api/mcq-engine (Module 27).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

export const getMcqPolicies = async () => {
  const res = await api.get('/mcq-engine/policies');
  return res.data.data;
};

export const previewMcqDelivery = async (payload) => {
  const res = await api.post('/mcq-engine/delivery-preview', payload);
  return res.data.data;
};

export const validateMcqResponse = async (payload) => {
  const res = await api.post('/mcq-engine/validate-response', payload);
  return res.data.data;
};

export const evaluateMcqPreview = async (payload) => {
  const res = await api.post('/mcq-engine/evaluate-preview', payload);
  return res.data.data;
};
