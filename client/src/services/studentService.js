// client/src/services/studentService.js
// Student API calls. The server is the authority: the institute, the role and the branch scope come from the session cookie — nothing here sends
// (or could usefully forge) an institute id, a role, a status for an edit, an admission number or a plan limit.

import api from './api';
import { describeError } from '../utils/describeError';

// Re-exported so callers keep importing everything student-related from this service
export { describeError };

/** @param {{ search?: string, status?: string, branch?: string, admittedFrom?: string, admittedTo?: string, archived?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listStudents = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/students', { params: clean });
  return response.data.data; // { students, pagination }
};

export const getStudent = async (studentId) => {
  const response = await api.get(`/students/${encodeURIComponent(studentId)}`);
  return response.data.data.student;
};

/** Admission: who the student is and which branch. The number, the status, the enrollment and the plan are the server's. */
export const createStudent = async (payload) => {
  const response = await api.post('/students', payload);
  return response.data.data.student;
};

export const updateStudent = async (studentId, payload) => {
  const response = await api.patch(`/students/${encodeURIComponent(studentId)}`, payload);
  return response.data.data.student;
};

/** @param {'active'|'inactive'|'suspended'|'completed'|'withdrawn'} status */
export const changeStudentStatus = async (studentId, status, reason = '') => {
  const response = await api.post(`/students/${encodeURIComponent(studentId)}/status`, reason ? { status, reason } : { status });
  return response.data.data.student;
};

export const archiveStudent = async (studentId, reason = '') => {
  const response = await api.post(`/students/${encodeURIComponent(studentId)}/archive`, reason ? { reason } : {});
  return response.data.data.student;
};
