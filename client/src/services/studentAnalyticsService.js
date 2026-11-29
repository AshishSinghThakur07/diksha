// client/src/services/studentAnalyticsService.js
// Frontend REST API Client for Student Performance Analytics (/api/student-analytics, Module 34).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined)
  );

export const getMyStudentAnalytics = async (params = {}) => {
  const res = await api.get('/student-analytics/me', { params: cleanParams(params) });
  return res.data.data;
};

export const getChildStudentAnalytics = async (studentId, params = {}) => {
  const res = await api.get(`/student-analytics/children/${encodeURIComponent(studentId)}`, {
    params: cleanParams(params),
  });
  return res.data.data;
};

export const listStaffAnalyticsStudents = async (params = {}) => {
  const res = await api.get('/student-analytics/students', { params: cleanParams(params) });
  return res.data.data;
};

export const getStaffStudentAnalytics = async (studentId, params = {}) => {
  const res = await api.get(`/student-analytics/students/${encodeURIComponent(studentId)}`, {
    params: cleanParams(params),
  });
  return res.data.data;
};
