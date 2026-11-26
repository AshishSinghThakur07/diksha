// client/src/services/tutorService.js
// Tutor API calls. The server is the authority: institute, role and scope come from the
// session cookie — nothing here sends (or could usefully forge) an institute id.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

/** @param {{ search?: string, status?: string, branch?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listTutors = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/tutors', { params: clean });
  return response.data.data; // { tutors, pagination }
};

export const getTutor = async (tutorId) => {
  const response = await api.get(`/tutors/${encodeURIComponent(tutorId)}`);
  return response.data.data.tutor;
};

export const createTutor = async (payload) => {
  const response = await api.post('/tutors', payload);
  return response.data.data.tutor;
};

export const updateTutor = async (tutorId, payload) => {
  const response = await api.patch(`/tutors/${encodeURIComponent(tutorId)}`, payload);
  return response.data.data.tutor;
};

export const updateTutorExpertise = async (tutorId, expertiseSubjects) => {
  const response = await api.patch(`/tutors/${encodeURIComponent(tutorId)}/expertise`, { expertiseSubjects });
  return response.data.data.tutor;
};

// ─── Lifecycle ────────────────────────────────────────────────────────────────
export const changeTutorStatus = async (tutorId, status, reason) => {
  const response = await api.post(`/tutors/${encodeURIComponent(tutorId)}/status`, { status, ...(reason ? { reason } : {}) });
  return response.data.data.tutor;
};

export const archiveTutor = async (tutorId, reason) => {
  const response = await api.post(`/tutors/${encodeURIComponent(tutorId)}/archive`, reason ? { reason } : {});
  return response.data.data.tutor;
};

// ─── Branch associations ───────────────────────────────────────────────────────
export const getTutorBranches = async (tutorId) => {
  const response = await api.get(`/tutors/${encodeURIComponent(tutorId)}/branches`);
  return response.data.data.branches;
};

export const assignTutorBranch = async (tutorId, branchId) => {
  const response = await api.post(`/tutors/${encodeURIComponent(tutorId)}/branches`, { branchId });
  return response.data.data.branches;
};

export const removeTutorBranch = async (tutorId, branchId) => {
  const response = await api.delete(`/tutors/${encodeURIComponent(tutorId)}/branches/${encodeURIComponent(branchId)}`);
  return response.data.data.branches;
};

// ─── Account linking ──────────────────────────────────────────────────────────
export const linkTutorAccount = async (tutorId, payload) => {
  const response = await api.post(`/tutors/${encodeURIComponent(tutorId)}/account-link`, payload);
  return response.data.data.tutor;
};

export const unlinkTutorAccount = async (tutorId, reason = '') => {
  const response = await api.post(`/tutors/${encodeURIComponent(tutorId)}/account-unlink`, reason ? { reason } : {});
  return response.data.data.tutor;
};
