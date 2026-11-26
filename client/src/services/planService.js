// client/src/services/planService.js
// Plan catalogue and platform plan management. Institute admins can read the plans on offer; only platform administrators
// can write (the server enforces both). A plan's status is never sent in an update — it changes only through the
// activate / deactivate / archive actions.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));
const enc = encodeURIComponent;

/** @returns {Promise<Array<{ key, type, label, unit, description, meter }>>} every entitlement a plan can grant */
export const getEntitlementCatalog = async () => (await api.get('/plans/catalog')).data.data.entitlements;

/** @returns {Promise<{ plans, pagination }>} institute admins see only plans on offer; platform admins see all */
export const listPlans = async (params = {}) => (await api.get('/plans', { params: clean(params) })).data.data;

export const getPlan = async (planId) => (await api.get(`/plans/${enc(planId)}`)).data.data.plan;

export const createPlan = async (payload) => (await api.post('/plans', payload)).data.data.plan;

export const updatePlan = async (planId, payload) => (await api.patch(`/plans/${enc(planId)}`, payload)).data.data.plan;

/** Replaces the plan's whole entitlement set: { 'branches.max': 5, 'students.max': null, 'ai_assistant.enabled': true } */
export const setPlanEntitlements = async (planId, entitlements) =>
  (await api.put(`/plans/${enc(planId)}/entitlements`, { entitlements })).data.data.plan;

export const PLAN_ACTIONS = Object.freeze(['activate', 'deactivate', 'archive']);

/** @param {'activate'|'deactivate'|'archive'} action */
export const changePlanStatus = async (planId, action) => {
  if (!PLAN_ACTIONS.includes(action)) throw new Error(`Unknown plan action "${action}"`);
  return (await api.post(`/plans/${enc(planId)}/${action}`, {})).data.data.plan;
};
