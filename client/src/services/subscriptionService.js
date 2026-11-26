// client/src/services/subscriptionService.js
// Subscription API calls. The server decides everything: the institute comes from the session cookie, and a platform
// administrator names the institute they are working on with the X-Institute-Id header (which the server ignores for
// everyone else). Nothing here sends — or could usefully forge — a status, price, currency, entitlement, limit or institute id
// in a request body.

import api from './api';
import { describeError } from '../utils/describeError';

export { describeError };

const forInstitute = (instituteId) => (instituteId ? { headers: { 'X-Institute-Id': instituteId } } : {});
const clean = (params) => Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v !== null && v !== undefined));

// ─── reads ────────────────────────────────────────────────────────────────────
/** @returns {Promise<{ subscription, hasCurrentSubscription, trialEligible }>} */
export const getSubscription = async ({ instituteId } = {}) => (await api.get('/subscription', forInstitute(instituteId))).data.data;

/** What the plan allows and how much is used. Every role may read it; it contains no billing data. */
export const getEntitlements = async ({ instituteId } = {}) => (await api.get('/subscription/entitlements', forInstitute(instituteId))).data.data;

/** @returns {Promise<{ events, pagination }>} */
export const getSubscriptionEvents = async (params = {}, { instituteId } = {}) =>
  (await api.get('/subscription/events', { params: clean(params), ...forInstitute(instituteId) })).data.data;

// ─── institute self-service ───────────────────────────────────────────────────
/** Only WHICH plan is sent; the server derives dates, status and price. */
export const startTrial = async (planId) => (await api.post('/subscription/trial', { planId })).data.data;

export const cancelSubscription = async ({ reason } = {}) => (await api.post('/subscription/cancel', reason ? { reason } : {})).data.data;

export const revokeCancellation = async () => (await api.post('/subscription/revoke-cancellation', {})).data.data;

/** A REQUEST: it changes nothing until a platform administrator applies it. */
export const requestPlanChange = async (planId, reason) =>
  (await api.post('/subscription/plan-change-request', reason ? { planId, reason } : { planId })).data.data;

// ─── platform administration ──────────────────────────────────────────────────
export const PLATFORM_ACTIONS = Object.freeze(['assign', 'activate', 'pause', 'past-due', 'renew', 'expire', 'change-plan']);

/** @returns {Promise<{ subscriptions, pagination }>} */
export const listSubscriptions = async (params = {}) => (await api.get('/subscriptions', { params: clean(params) })).data.data;

/** @returns {Promise<{ institutes, pagination }>} institutes a subscription can still be assigned to */
export const listUnsubscribedInstitutes = async (params = {}) => (await api.get('/subscriptions/unsubscribed', { params: clean(params) })).data.data;

/**
 * One platform lifecycle action on the given institute's subscription.
 * @param {'assign'|'activate'|'pause'|'past-due'|'renew'|'expire'|'change-plan'} action
 * @param {object} [body]  e.g. { planId }, { reason }, { planId, reason, force }
 */
export const runPlatformAction = async (action, instituteId, body = {}) => {
  if (!PLATFORM_ACTIONS.includes(action)) throw new Error(`Unknown subscription action "${action}"`);
  return (await api.post(`/subscription/${action}`, body, forInstitute(instituteId))).data.data;
};
