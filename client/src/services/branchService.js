// client/src/services/branchService.js
// Branch API calls. The server is the authority: institute, role and branch scope come from the
// session cookie — nothing here sends (or could usefully forge) an institute id.

import api from './api';
import { describeError } from '../utils/describeError';

// Re-exported so callers keep importing everything branch-related from this service
export { describeError };

/** @param {{ search?: string, status?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listBranches = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
  const response = await api.get('/branches', { params: clean });
  return response.data.data; // { branches, pagination }
};

export const getBranch = async (branchId) => {
  const response = await api.get(`/branches/${encodeURIComponent(branchId)}`);
  return response.data.data.branch;
};

export const createBranch = async (payload) => {
  const response = await api.post('/branches', payload);
  return response.data.data.branch;
};

export const updateBranch = async (branchId, payload) => {
  const response = await api.patch(`/branches/${encodeURIComponent(branchId)}`, payload);
  return response.data.data.branch;
};

// ─── Lifecycle ────────────────────────────────────────────────────────────────
/** @param {'activate'|'suspend'|'archive'} action */
export const changeBranchStatus = async (branchId, action) => {
  const response = await api.post(`/branches/${encodeURIComponent(branchId)}/${action}`, {});
  return response.data.data.branch;
};

// ─── Settings ─────────────────────────────────────────────────────────────────
/** @returns {Promise<{ overrides, inherited, effective, sources }>} */
export const getBranchSettings = async (branchId) => {
  const response = await api.get(`/branches/${encodeURIComponent(branchId)}/settings`);
  return response.data.data.settings;
};

/** A value sets an override, null restores inheritance, omitted keys are untouched. */
export const updateBranchSettings = async (branchId, payload) => {
  const response = await api.patch(`/branches/${encodeURIComponent(branchId)}/settings`, payload);
  return response.data.data.settings;
};

// ─── Members ──────────────────────────────────────────────────────────────────
export const getBranchMembers = async (branchId) => {
  const response = await api.get(`/branches/${encodeURIComponent(branchId)}/members`);
  return response.data.data.members;
};

export const getMemberCandidates = async (branchId, search = '') => {
  const response = await api.get(`/branches/${encodeURIComponent(branchId)}/member-candidates`, {
    params: search ? { search } : {},
  });
  return response.data.data.candidates;
};

/** Only WHO is sent; the server derives the membership role and the institute. */
export const addBranchMember = async (branchId, userId) => {
  const response = await api.post(`/branches/${encodeURIComponent(branchId)}/members`, { userId });
  return response.data.data.member;
};

export const removeBranchMember = async (branchId, userId) => {
  await api.delete(`/branches/${encodeURIComponent(branchId)}/members/${encodeURIComponent(userId)}`);
};

// ─── Context / current branch ─────────────────────────────────────────────────
export const getBranchContext = async () => {
  const response = await api.get('/branches/context');
  return response.data.data;
};

/** branchId null clears the selection. The server validates it; the result is what it accepted. */
export const setActiveBranch = async (branchId) => {
  const response = await api.post('/branches/active', { branchId });
  return response.data.data.activeBranchId;
};
