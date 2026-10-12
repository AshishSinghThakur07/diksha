// client/src/services/parentService.js
import axios from 'axios';

const api = axios.create({
  baseURL: '/api/parents',
  headers: { 'Content-Type': 'application/json' },
});

export const listParents = async (params = {}) => {
  const res = await api.get('/', { params });
  return res.data;
};

export const getParent = async (parentId) => {
  const res = await api.get(`/${parentId}`);
  return res.data;
};

export const createParent = async (payload) => {
  const res = await api.post('/', payload);
  return res.data;
};

export const updateParent = async (parentId, payload) => {
  const res = await api.patch(`/${parentId}`, payload);
  return res.data;
};

export const archiveParent = async (parentId, reason) => {
  const res = await api.post(`/${parentId}/archive`, { reason });
  return res.data;
};

export const getParentStudents = async (parentId) => {
  const res = await api.get(`/${parentId}/students`);
  return res.data;
};

export const getStudentGuardians = async (studentId) => {
  const res = await axios.get(`/api/students/${studentId}/guardians`);
  return res.data;
};

export const linkStudentGuardian = async (studentId, payload) => {
  const res = await axios.post(`/api/students/${studentId}/guardians`, payload);
  return res.data;
};

export const unlinkStudentGuardian = async (studentId, relationshipId, reason) => {
  const res = await axios.post(`/api/students/${studentId}/guardians/${relationshipId}/unlink`, { reason });
  return res.data;
};

export default {
  listParents,
  getParent,
  createParent,
  updateParent,
  archiveParent,
  getParentStudents,
  getStudentGuardians,
  linkStudentGuardian,
  unlinkStudentGuardian,
};
