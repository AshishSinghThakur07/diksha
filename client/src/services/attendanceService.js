// client/src/services/attendanceService.js
// Attendance Management API client (/api/attendance) + CSV / formatting helpers.

import api from './api';
import { describeError } from '../utils/describeError';
import {
  formatAttendancePercentage,
  getTodayDateKey,
  getCurrentMonthKey,
  buildAttendanceCsvString,
  buildAttendancePdfBytes,
} from '../utils/attendanceExport';

export {
  describeError,
  formatAttendancePercentage,
  getTodayDateKey,
  getCurrentMonthKey,
  buildAttendanceCsvString,
  buildAttendancePdfBytes,
};

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const createAttendanceSession = async (payload) => {
  const response = await api.post('/attendance/sessions', payload);
  return response.data.data.session;
};

export const listAttendanceSessions = async (params = {}) => {
  const response = await api.get('/attendance/sessions', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceSession = async (id) => {
  const response = await api.get(`/attendance/sessions/${encodeURIComponent(id)}`);
  return response.data.data;
};

export const updateAttendanceSession = async (id, payload) => {
  const response = await api.patch(`/attendance/sessions/${encodeURIComponent(id)}`, payload);
  return response.data.data.session;
};

export const deleteAttendanceSession = async (id) => {
  const response = await api.delete(`/attendance/sessions/${encodeURIComponent(id)}`);
  return response.data.data;
};

export const bulkMarkAttendance = async (sessionId, payload) => {
  const response = await api.post(`/attendance/sessions/${encodeURIComponent(sessionId)}/records`, payload);
  return response.data.data.session;
};

export const updateAttendanceRecord = async (sessionId, recordId, payload) => {
  const response = await api.patch(
    `/attendance/sessions/${encodeURIComponent(sessionId)}/records/${encodeURIComponent(recordId)}`,
    payload
  );
  return response.data.data.session;
};

export const getBatchAttendance = async (batchId, params = {}) => {
  const response = await api.get(`/attendance/batch/${encodeURIComponent(batchId)}`, { params: cleanParams(params) });
  return response.data.data;
};

export const getStudentAttendance = async (studentId, params = {}) => {
  const response = await api.get(`/attendance/student/${encodeURIComponent(studentId)}`, { params: cleanParams(params) });
  return response.data.data;
};

export const getMyStudentAttendance = async (params = {}) => {
  const response = await api.get('/attendance/student/me', { params: cleanParams(params) });
  return response.data.data;
};

export const getMyParentChildrenAttendance = async (params = {}) => {
  const response = await api.get('/attendance/parent/children', { params: cleanParams(params) });
  return response.data.data;
};

export const getMyTeacherAttendance = async (params = {}) => {
  const response = await api.get('/attendance/teacher/me', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceAnalytics = async (params = {}) => {
  const response = await api.get('/attendance/analytics', { params: cleanParams(params) });
  return response.data.data;
};

export const getAttendanceReports = async (params = {}) => {
  const response = await api.get('/attendance/reports', { params: cleanParams(params) });
  return response.data.data;
};

export const exportAttendanceCsv = (rows = [], filename = 'diksha-attendance-report.csv') => {
  const csv = buildAttendanceCsvString(rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

export const exportAttendancePdf = (
  { title = 'DIKSHA Attendance Report', summary = null, rows = [] } = {},
  filename = 'diksha-attendance-report.pdf'
) => {
  const pdfContent = buildAttendancePdfBytes({ title, summary, rows });
  const blob = new Blob([pdfContent], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};
