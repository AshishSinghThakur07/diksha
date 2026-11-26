// client/src/services/attendanceAnalyticsService.js
// Attendance Analytics & Insights API client (/api/attendance-analytics) for Module 18.

import api from './api';
import { describeError } from '../utils/describeError';
import { formatAttendancePercentage, getCurrentMonthKey, getTodayDateKey } from '../utils/attendanceExport';

export {
  describeError,
  formatAttendancePercentage,
  getCurrentMonthKey,
  getTodayDateKey,
};

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const getAnalyticsOverview = async (params = {}) => {
  const response = await api.get('/attendance-analytics/overview', { params: cleanParams(params) });
  return response.data.data;
};

export const getDailyAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/daily', { params: cleanParams(params) });
  return response.data.data;
};

export const getWeeklyAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/weekly', { params: cleanParams(params) });
  return response.data.data;
};

export const getMonthlyAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/monthly', { params: cleanParams(params) });
  return response.data.data;
};

export const getBatchComparisonAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/batches', { params: cleanParams(params) });
  return response.data.data;
};

export const getStudentAnalyticsById = async (studentId, params = {}) => {
  const response = await api.get(`/attendance-analytics/students/${encodeURIComponent(studentId)}`, {
    params: cleanParams(params),
  });
  return response.data.data;
};

export const getMyStudentAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/student/me', { params: cleanParams(params) });
  return response.data.data;
};

export const getMyParentChildrenAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/parent/children', { params: cleanParams(params) });
  return response.data.data;
};

export const getMyTeacherAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/teachers/me', { params: cleanParams(params) });
  return response.data.data;
};

export const getTeacherAnalyticsById = async (teacherId, params = {}) => {
  const response = await api.get(`/attendance-analytics/teachers/${encodeURIComponent(teacherId)}`, {
    params: cleanParams(params),
  });
  return response.data.data;
};

export const getSubjectAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/subjects', { params: cleanParams(params) });
  return response.data.data;
};

export const getLowAttendanceAnalytics = async (params = {}) => {
  const response = await api.get('/attendance-analytics/low-attendance', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceTrends = async (params = {}) => {
  const response = await api.get('/attendance-analytics/trends', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceInsights = async (params = {}) => {
  const response = await api.get('/attendance-analytics/insights', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceAnalyticsReports = async (params = {}) => {
  const response = await api.get('/attendance-analytics/reports', { params: cleanParams(params) });
  return response.data.data;
};
