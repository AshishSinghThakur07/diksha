// client/src/services/academicSessionService.js
// Academic Session API calls. The server is the authority: institute, role and branch scope come from
// the session cookie — nothing here sends (or could usefully forge) an institute id.

import api from './api';
import { describeError } from '../utils/describeError';

// Re-exported so callers keep importing everything session-related from this service
export { describeError };

/** @param {{ search?: string, status?: string, branch?: string, current?: 'true'|'false', sort?: string, page?: number, limit?: number }} [params] */
export const listAcademicSessions = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/academic-sessions', { params: clean });
  return response.data.data; // { sessions, pagination }
};

export const getAcademicSession = async (sessionId) => {
  const response = await api.get(`/academic-sessions/${encodeURIComponent(sessionId)}`);
  return response.data.data.session;
};

/** branchId omitted/null: institute-wide (the common case). The code, status and isCurrent are the server's. */
export const createAcademicSession = async (payload) => {
  const response = await api.post('/academic-sessions', payload);
  return response.data.data.session;
};

export const updateAcademicSession = async (sessionId, payload) => {
  const response = await api.patch(`/academic-sessions/${encodeURIComponent(sessionId)}`, payload);
  return response.data.data.session;
};

/** @param {'upcoming'|'active'|'completed'|'archived'} status */
export const changeAcademicSessionStatus = async (sessionId, status, reason = '') => {
  const response = await api.post(`/academic-sessions/${encodeURIComponent(sessionId)}/status`, reason ? { status, reason } : { status });
  return response.data.data.session;
};

/** Makes this (already active) session the institute's current one. */
export const setCurrentAcademicSession = async (sessionId) => {
  const response = await api.post(`/academic-sessions/${encodeURIComponent(sessionId)}/current`, {});
  return response.data.data.session;
};

export const archiveAcademicSession = async (sessionId, reason = '') => {
  const response = await api.post(`/academic-sessions/${encodeURIComponent(sessionId)}/archive`, reason ? { reason } : {});
  return response.data.data.session;
};
