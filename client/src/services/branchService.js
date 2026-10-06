// client/src/services/branchService.js
// Branch API calls. The server is the authority: institute, role and branch scope come from the
// session cookie — nothing here sends (or could usefully forge) an institute id.

import api from './api';

/** @param {{ search?: string, status?: string, sort?: string, page?: number, limit?: number }} [params] */
export const listBranches = async (params = {}) => {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));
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

/**
 * Classify a failed request for the UI.
 * @returns {{ kind: 'network'|'validation'|'conflict'|'forbidden'|'notFound'|'auth'|'server',
 *            message: string, fieldErrors: Record<string,string>, code: string|null }}
 */
export const describeError = (error) => {
  if (!error?.response) {
    return {
      kind: 'network',
      message: 'We could not reach the server. Check your connection and try again.',
      fieldErrors: {},
      code: null,
    };
  }
  const { status, data } = error.response;
  const fieldErrors = data?.errors || {};
  const code = data?.code || null;
  const message = data?.message || 'Something went wrong. Please try again.';
  if (status === 400) return { kind: 'validation', message, fieldErrors, code };
  if (status === 401) return { kind: 'auth', message: 'Your session has expired. Please sign in again.', fieldErrors, code };
  if (status === 403) return { kind: 'forbidden', message, fieldErrors, code };
  if (status === 404) return { kind: 'notFound', message, fieldErrors, code };
  if (status === 409) return { kind: 'conflict', message, fieldErrors, code };
  return { kind: 'server', message: 'Something went wrong on our side. Please try again.', fieldErrors, code };
};
