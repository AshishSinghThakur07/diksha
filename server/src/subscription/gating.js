// server/src/subscription/gating.js
// FEATURE GATING: may this institute use a feature / how much capacity is left?
//
//   Authenticated → Role → Permission → Institute → Branch → SUBSCRIPTION ENTITLEMENT → USAGE LIMIT
//
// The first five steps are authorization (authorization/*); this module is the last two. Permission ≠ entitlement:
// `student.create` says WHO may create students, `students.max` says how many the institute's plan allows. A feature is
// usable only when BOTH pass — see canUseFeature().
//
// Efficiency: the subscription context is resolved with ONE aggregation (subscriptions ⟕ plans ⟕ plan_entitlements) and
// memoized per request (the AccessContext object is created once per request). Usage is counted on demand and never cached.
//
// Deny by default: no subscription, not entitled (paused / cancelled / expired), unknown feature, unmetered limit with no
// stated usage ⇒ denied.
//
// Used by services (assertEntitlement / assertCapacity), by Express middleware (requireEntitlement / requireCapacity) and
// by the entitlements endpoint. The client may mirror these answers for UX, but the server is the only enforcement.

const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const AppError = require('../utils/AppError');
const { decide } = require('../authorization/accessContext');
const { catalogEntry } = require('./catalog');
const { resolveFromRows, applyOverrides } = require('./entitlements');
const { computeState } = require('./state');
const { getUsageForEntitlement } = require('./usage');
const clock = require('./clock');

// ─── the subscription context ─────────────────────────────────────────────────
/**
 * The institute's current subscription state with its plan and entitlements — one database round trip.
 * The latest subscription decides (a new one is only ever created when none is effective), so an institute whose trial
 * just ended reports TRIAL_EXPIRED rather than a generic "no subscription".
 */
const loadSubscriptionContext = async (instituteId, now = clock.now()) => {
  const { rows: [row] } = await Subscription.db.pool.query(`SELECT s.*, to_jsonb(p) AS plan_record,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('key', key, 'enabled', enabled, 'limit', "limit", 'unlimited', unlimited))
      FROM plan_entitlements WHERE plan_id = p.id), '[]') AS plan_rows,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('key', key, 'value', value))
      FROM institute_entitlement_overrides WHERE institute_id = s.institute_id), '[]') AS overrides
    FROM subscriptions s LEFT JOIN plans p ON p.id = s.plan_id WHERE s.institute_id = $1
    ORDER BY s.created_at DESC NULLS LAST, s.id DESC LIMIT 1`, [String(instituteId)]);
  const subscription = row ? Subscription.collection.decode(row) : null;
  const state = computeState(subscription, now);
  const plan = row?.plan_record ? Plan.collection.decode(row.plan_record) : null;
  const entitlements = plan ? applyOverrides(row.plan_rows.map(({ key, enabled, limit, unlimited }) => ({
    key, enabled, limit: unlimited ? null : (limit ?? undefined),
  })), row.overrides) : resolveFromRows();
  return {
    instituteId: String(instituteId),
    subscription,
    plan,
    entitlements,
    state,
    active: state.isEntitled && !!plan, // nothing is granted without BOTH an entitled state and a plan
  };
};

const memo = new WeakMap(); // AccessContext (one per request) → Promise<context>

/** Per-request memoized context: repeated checks within one request cost one query. */
const contextFor = (access) => {
  if (!memo.has(access)) memo.set(access, loadSubscriptionContext(access.instituteId));
  return memo.get(access);
};

// ─── pure helpers over a context ──────────────────────────────────────────────
const isBooleanKey = (key) => catalogEntry(key) && catalogEntry(key).type === 'boolean';
const isNumberKey = (key) => catalogEntry(key) && catalogEntry(key).type === 'number';

/** Is a boolean feature granted right now? (Unknown key, no subscription or not entitled ⇒ false.) */
const hasEntitlement = (ctx, key) => !!ctx && ctx.active && isBooleanKey(key) && ctx.entitlements[key].enabled === true;

/** The numeric limit right now: a number, `null` = unlimited, 0 when nothing is granted. */
const getLimit = (ctx, key) => {
  if (!ctx || !ctx.active || !isNumberKey(key)) return 0;
  return ctx.entitlements[key].limit;
};

const denial = (ctx) => (ctx && ctx.state && ctx.state.denial) || { code: 'SUBSCRIPTION_REQUIRED', message: 'Your institute does not have an active subscription.' };

// ─── limit checks ─────────────────────────────────────────────────────────────
/**
 * Is there room for `requested` more of this resource?
 * @param {{ requested?: number, used?: number|null }} [options]
 *        used: pass the caller's own count for resources without a meter (e.g. storage); otherwise the meter is asked.
 * @returns {Promise<{ allowed, key, limit, unlimited, used, remaining, requested, reason }>}
 */
const checkLimit = async (access, key, { requested = 1, used: knownUsed } = {}) => {
  const entry = catalogEntry(key);
  if (!entry || entry.type !== 'number') throw new TypeError(`"${key}" is not a numeric entitlement`);
  const ctx = await contextFor(access);
  const base = { key, requested, limit: 0, unlimited: false, used: null, remaining: 0 };

  if (!ctx.active) return { ...base, allowed: false, reason: denial(ctx).code };

  const limit = getLimit(ctx, key);
  if (limit === null) return { ...base, allowed: true, limit: null, unlimited: true, remaining: null, reason: null };

  const used = knownUsed !== undefined && knownUsed !== null ? knownUsed : await getUsageForEntitlement(access.instituteId, key);
  if (used === null) return { ...base, limit, allowed: false, reason: 'USAGE_UNKNOWN' }; // cannot verify ⇒ deny
  const remaining = Math.max(0, limit - used);
  const allowed = used + requested <= limit;
  return { ...base, allowed, limit, used, remaining, reason: allowed ? null : 'PLAN_LIMIT_REACHED' };
};

/** How many more can be created (null = unlimited). */
const getRemainingCapacity = async (access, key, options) => {
  const result = await checkLimit(access, key, { ...options, requested: 0 });
  return result.allowed || result.reason === 'PLAN_LIMIT_REACHED' ? result.remaining : 0;
};

// ─── assertions (throw safe, actionable 403s) ─────────────────────────────────
const lowerLabel = (key) => catalogEntry(key).label.toLowerCase();

/** The 403 for "this plan has no room left" (also used by callers that verify capacity AFTER writing). */
const planLimitError = (key, limit, used, requested = 1) =>
  AppError.forbidden(`You have reached the ${lowerLabel(key)} limit for your current plan.`, {
    code: 'PLAN_LIMIT_REACHED',
    details: { key, limit, used, requested },
  });

const assertEntitlement = async (access, key) => {
  if (!catalogEntry(key) || catalogEntry(key).type !== 'boolean') throw new TypeError(`"${key}" is not a boolean entitlement`);
  const ctx = await contextFor(access);
  if (!ctx.active) {
    const d = denial(ctx);
    throw AppError.forbidden(d.message, { code: d.code });
  }
  if (!hasEntitlement(ctx, key)) {
    throw AppError.forbidden(`${catalogEntry(key).label} is not included in your current plan.`, {
      code: 'FEATURE_UNAVAILABLE',
      details: { feature: key, plan: ctx.plan ? ctx.plan.name : null },
    });
  }
};

const assertCapacity = async (access, key, requested = 1, options = {}) => {
  const result = await checkLimit(access, key, { ...options, requested });
  if (result.allowed) return result;
  if (result.reason === 'PLAN_LIMIT_REACHED') throw planLimitError(key, result.limit, result.used, requested);
  const ctx = await contextFor(access);
  const d = result.reason === 'USAGE_UNKNOWN'
    ? { code: 'USAGE_UNKNOWN', message: 'We could not verify your current usage. Please try again later.' }
    : denial(ctx);
  throw AppError.forbidden(d.message, { code: d.code });
};

/** Permission AND entitlement — the combined check future modules should use at their entry points. */
const canUseFeature = async (access, permission, entitlementKey) => {
  if (!decide(access, permission).allowed) return false;
  const ctx = await contextFor(access);
  return hasEntitlement(ctx, entitlementKey);
};

module.exports = {
  loadSubscriptionContext,
  contextFor,
  hasEntitlement,
  getLimit,
  checkLimit,
  getRemainingCapacity,
  assertEntitlement,
  assertCapacity,
  planLimitError,
  canUseFeature,
};
