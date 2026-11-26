// client/src/services/userService.js
// Institute User Management API calls (/api/users).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

/** @param {{ role?: string, status?: string, search?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listUsers = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/users', { params: clean });
  return response.data.data; // { users, pagination }
};

export const getUser = async (userId) => {
  const response = await api.get(`/users/${encodeURIComponent(userId)}`);
  return response.data.data.user;
};

export const createUser = async (payload) => {
  const response = await api.post('/users', payload);
  return response.data.data.user;
};

export const updateUser = async (userId, payload) => {
  const response = await api.patch(`/users/${encodeURIComponent(userId)}`, payload);
  return response.data.data.user;
};

export const changeUserStatus = async (userId, status) => {
  const response = await api.post(`/users/${encodeURIComponent(userId)}/status`, { status });
  return response.data.data.user;
};

export const linkStudentAccount = async (userId, studentId) => {
  const response = await api.post(`/users/${encodeURIComponent(userId)}/student-link`, { studentId });
  return response.data.data.user;
};

export const unlinkStudentAccount = async (userId, reason = '') => {
  const response = await api.post(`/users/${encodeURIComponent(userId)}/student-unlink`, reason ? { reason } : {});
  return response.data.data.user;
};
