// client/src/services/timetableService.js
// Timetable Management API client (/api/timetables).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const cleanParams = (params = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

export const listTimetables = async (params = {}) => {
  const response = await api.get('/timetables', { params: cleanParams(params) });
  return response.data.data;
};

export const createTimetable = async (payload) => {
  const response = await api.post('/timetables', payload);
  return response.data.data.timetable;
};

export const updateTimetable = async (id, payload) => {
  const response = await api.patch(`/timetables/${encodeURIComponent(id)}`, payload);
  return response.data.data.timetable;
};

export const deleteTimetable = async (id) => {
  const response = await api.delete(`/timetables/${encodeURIComponent(id)}`);
  return response.data.data;
};

export const checkTimetableConflicts = async (params = {}) => {
  const response = await api.get('/timetables/conflicts', { params: cleanParams(params) });
  return response.data.data;
};

export const getMyTeacherTimetable = async () => {
  const response = await api.get('/timetables/teacher/me');
  return response.data.data;
};

export const getMyStudentTimetable = async () => {
  const response = await api.get('/timetables/student/me');
  return response.data.data;
};

export const getMyParentChildrenTimetables = async () => {
  const response = await api.get('/timetables/parent/children');
  return response.data.data;
};

export const exportTimetableCsv = (entries = [], filename = 'diksha-timetable.csv') => {
  const header = ['Day', 'Start Time', 'End Time', 'Type', 'Batch', 'Subject', 'Teacher', 'Room', 'Status', 'Description'];
  const escape = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = entries.map((e) => [
    e.dayOfWeek,
    e.startTime,
    e.endTime,
    e.entryType,
    e.batch ? `${e.batch.name} (${e.batch.batchCode})` : '',
    e.subject ? e.subject.name : e.title || '',
    e.teacher ? e.teacher.fullName : '',
    e.room || '',
    e.status,
    e.description || '',
  ]);
  const csv = [header, ...rows].map((r) => r.map(escape).join(',')).join('\n');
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
