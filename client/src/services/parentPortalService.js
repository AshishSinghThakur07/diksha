// client/src/services/parentPortalService.js
// Self-service Parent Portal API client (/api/parents/me). Uses session cookies (`withCredentials: true`).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const OBJECT_ID_REGEX = /^[a-f\d]{24}$/i;

export const parentChildPath = (studentId) =>
  (OBJECT_ID_REGEX.test(String(studentId || '')) ? ['/dashboard', 'children', String(studentId)].join('/') : '/dashboard');

export const getMyPortalProfile = async () => {
  const response = await api.get('/parents/me');
  return response.data.data;
};

export const updateMyPortalProfile = async (payload) => {
  const response = await api.patch('/parents/me', payload);
  return response.data.data;
};

export const getMyChildren = async () => {
  const response = await api.get('/parents/me/children');
  return response.data.data;
};

export const getMyChildDetails = async (studentId) => {
  const response = await api.get(`/parents/me/children/${encodeURIComponent(studentId)}`);
  return response.data.data;
};
