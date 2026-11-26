// client/src/services/parentService.js
// Parent & Guardian API calls. Uses the shared session-authenticated Axios instance (`api`).

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

// ─── Parents ──────────────────────────────────────────────────────────────────
export const listParents = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/parents', { params: clean });
  return response.data.data; // { parents, pagination }
};

export const getParent = async (parentId) => {
  const response = await api.get(`/parents/${encodeURIComponent(parentId)}`);
  return response.data.data.parent;
};

export const createParent = async (payload) => {
  const response = await api.post('/parents', payload);
  return response.data.data.parent;
};

export const updateParent = async (parentId, payload) => {
  const response = await api.patch(`/parents/${encodeURIComponent(parentId)}`, payload);
  return response.data.data.parent;
};

export const archiveParent = async (parentId, reason = '') => {
  const response = await api.post(`/parents/${encodeURIComponent(parentId)}/archive`, reason ? { reason } : {});
  return response.data.data.parent;
};

export const getParentStudents = async (parentId) => {
  const response = await api.get(`/parents/${encodeURIComponent(parentId)}/students`);
  return response.data.data.students;
};

export const linkParentAccount = async (parentId, payload) => {
  const response = await api.post(`/parents/${encodeURIComponent(parentId)}/account-link`, payload);
  return response.data.data.parent;
};

export const unlinkParentAccount = async (parentId, reason = '') => {
  const response = await api.post(`/parents/${encodeURIComponent(parentId)}/account-unlink`, reason ? { reason } : {});
  return response.data.data.parent;
};

// ─── Student-Guardian Relationships ───────────────────────────────────────────
export const getStudentGuardians = async (studentId) => {
  const response = await api.get(`/students/${encodeURIComponent(studentId)}/guardians`);
  return response.data.data.guardians;
};

export const linkGuardian = async (studentId, payload) => {
  const response = await api.post(`/students/${encodeURIComponent(studentId)}/guardians`, payload);
  return response.data.data.relationship;
};

export const updateGuardianRelationship = async (studentId, relationshipId, payload) => {
  const response = await api.patch(
    `/students/${encodeURIComponent(studentId)}/guardians/${encodeURIComponent(relationshipId)}`,
    payload
  );
  return response.data.data.relationship;
};

export const unlinkGuardian = async (studentId, relationshipId, reason = '') => {
  const response = await api.post(
    `/students/${encodeURIComponent(studentId)}/guardians/${encodeURIComponent(relationshipId)}/unlink`,
    reason ? { reason } : {}
  );
  return response.data.data.relationship;
};
