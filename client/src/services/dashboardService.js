// client/src/services/dashboardService.js
// Dashboard API calls. The server decides which dashboard applies and what it contains: nothing here sends (or could usefully forge) a
// role, an institute id or a subscription status. The one identifier a request may carry is an optional branch id, which the server
// validates against the caller's institute AND branch scope before it reads anything.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

/** @returns {Promise<{ dashboard: 'platform'|'institute'|'branch'|null, path: string|null, role: string|null, reason: string|null }>} */
export const resolveDashboard = async () => (await api.get('/dashboard')).data.data;

export const getPlatformDashboard = async () => (await api.get('/dashboard/platform')).data.data;

export const getInstituteDashboard = async () => (await api.get('/dashboard/institute')).data.data;

/** @param {{ branch?: string }} [options]  branch: an id from a link on our own pages; the server re-checks it */
export const getBranchDashboard = async ({ branch } = {}) =>
  (await api.get('/dashboard/branch', { params: branch ? { branch } : {} })).data.data;
