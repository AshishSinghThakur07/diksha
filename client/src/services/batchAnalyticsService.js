// client/src/services/batchAnalyticsService.js
// Frontend REST API Client for Batch Analytics (/api/batch-analytics, Module 35).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const listAnalyticsBatches = async (params = {}) => {
  const res = await api.get('/batch-analytics', { params: cleanParams(params) });
  return res.data.data;
};

export const getBatchAnalyticsDashboard = async (batchId, params = {}) => {
  const res = await api.get(`/batch-analytics/${encodeURIComponent(batchId)}/dashboard`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const getPlatformBatchAnalyticsSummary = async () => {
  const res = await api.get('/batch-analytics/platform');
  return res.data.data;
};

export const exportBatchAnalyticsFile = async (batchId, format = 'csv', params = {}) => {
  const res = await api.get(`/batch-analytics/${encodeURIComponent(batchId)}/export`, {
    params: cleanParams({ ...params, format }),
    responseType: 'blob',
  });
  return res.data;
};
