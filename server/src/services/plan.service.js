// server/src/services/plan.service.js
// Plan management. Route → Controller → Service → Model.
//
//   • Platform admins (plan.manage) create, edit, set entitlements and move plans through their lifecycle.
//   • Institute admins (plan.read) only SEE plans that are on offer (active) — never inactive/archived ones, never write.
//   • Plans are never deleted. Price, currency and billing interval of a plan that any subscription references are frozen
//     (create a new plan instead), so history cannot be rewritten.

const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { decide } = require('../authorization/accessContext');
const { PLAN_STATUS } = require('../subscription/constants');
const { formatMoney } = require('../subscription/money');
const { PLAN_ACTIONS, canTransitionPlan } = require('../subscription/planLifecycle');
const {
  resolveFromRows, toEntitlementList, parseEntitlementInput, loadRowsForPlans, loadPlanEntitlementRows, replacePlanEntitlements,
} = require('../subscription/entitlements');
const { listCatalog } = require('../subscription/catalog');
const {
  parse, objectIdSchema, createPlanSchema, updatePlanSchema, entitlementsBodySchema, listPlansQuerySchema,
} = require('../validators/plan.validator');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const assertCan = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};
const isPlatform = (access) => access.isPlatformAdmin === true;

/**
 * Is any subscription (any status, any institute) pointing at this plan? A platform-level question, so the tenant guard is
 * bypassed EXPLICITLY (never through the raw collection). Every caller is platform-only: plan.manage, or an isPlatform() branch.
 */
const isPlanInUse = async (planId) => !!(await Subscription.exists({ planId }).unscoped());

const toPlanDTO = (plan, entitlementRows, { includeAdminFields = false, inUse = false } = {}) => ({
  id: String(plan._id),
  code: plan.code,
  name: plan.name,
  description: plan.description || '',
  status: plan.status,
  billingInterval: plan.billingInterval,
  priceMinor: plan.priceMinor === undefined ? null : plan.priceMinor,
  currency: plan.currency,
  priceFormatted: plan.priceMinor === null || plan.priceMinor === undefined ? null : formatMoney(plan.priceMinor, plan.currency),
  trialDays: plan.trialDays || 0,
  sortOrder: plan.sortOrder === undefined ? 100 : plan.sortOrder,
  entitlements: toEntitlementList(resolveFromRows(entitlementRows, { existingPlan: true })),
  ...(includeAdminFields ? { inUse, createdAt: plan.createdAt, updatedAt: plan.updatedAt } : {}),
});

const loadPlanOr404 = async (id) => {
  parse(objectIdSchema, id);
  const plan = await Plan.findById(id).lean();
  if (!plan) throw AppError.notFound('Plan not found.');
  return plan;
};

const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    return AppError.conflict('This plan code is already in use.', { errors: { code: 'This plan code is already in use.' } });
  }
  return err;
};

// ─── read ─────────────────────────────────────────────────────────────────────
const getCatalog = async (access) => {
  assertCan(access, PERMISSIONS.PLAN_READ);
  return { entitlements: listCatalog() };
};

const listPlans = async (access, query = {}) => {
  assertCan(access, PERMISSIONS.PLAN_READ);
  const { status, search, page, limit } = parse(listPlansQuerySchema, query);

  const filter = {};
  if (isPlatform(access)) {
    if (status) filter.status = status;
  } else {
    filter.status = PLAN_STATUS.ACTIVE; // institutes only ever see what is on offer
  }
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { code: rx }];
  }

  const [plans, total] = await Promise.all([
    Plan.find(filter).sort({ sortOrder: 1, name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Plan.countDocuments(filter),
  ]);
  const rowsByPlan = await loadRowsForPlans(plans.map((p) => p._id));

  let inUse = new Set();
  if (isPlatform(access) && plans.length > 0) {
    const used = await Subscription.distinct('planId', { planId: { $in: plans.map((p) => p._id) } }).unscoped();
    inUse = new Set(used.map(String));
  }

  return {
    plans: plans.map((p) => toPlanDTO(p, rowsByPlan.get(String(p._id)) || [], { includeAdminFields: isPlatform(access), inUse: inUse.has(String(p._id)) })),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getPlan = async (access, id) => {
  assertCan(access, PERMISSIONS.PLAN_READ);
  const plan = await loadPlanOr404(id);
  // Institutes cannot even confirm that a non-offered plan exists
  if (!isPlatform(access) && plan.status !== PLAN_STATUS.ACTIVE) throw AppError.notFound('Plan not found.');
  const rows = await loadPlanEntitlementRows(plan._id);
  return toPlanDTO(plan, rows, { includeAdminFields: isPlatform(access), inUse: isPlatform(access) ? await isPlanInUse(plan._id) : false });
};

// ─── write (platform only) ────────────────────────────────────────────────────
const createPlan = async (access, body) => {
  assertCan(access, PERMISSIONS.PLAN_MANAGE);
  const input = parse(createPlanSchema, body);
  let created;
  try {
    created = await Plan.create({ ...input, status: PLAN_STATUS.INACTIVE, createdBy: access.userId, updatedBy: access.userId });
  } catch (err) {
    throw mapWriteError(err);
  }
  return toPlanDTO(created.toObject(), [], { includeAdminFields: true, inUse: false });
};

const FROZEN_WHEN_IN_USE = ['priceMinor', 'currency', 'billingInterval'];

const updatePlan = async (access, id, body) => {
  assertCan(access, PERMISSIONS.PLAN_MANAGE);
  const plan = await loadPlanOr404(id);
  if (plan.status === PLAN_STATUS.ARCHIVED) {
    throw AppError.conflict('An archived plan is read-only.', { code: 'PLAN_ARCHIVED' });
  }
  const input = parse(updatePlanSchema, body);

  const inUse = await isPlanInUse(plan._id);
  const touched = FROZEN_WHEN_IN_USE.filter((f) => input[f] !== undefined && input[f] !== plan[f]);
  if (inUse && touched.length > 0) {
    throw AppError.conflict(
      'Price, currency and billing interval cannot change while subscriptions reference this plan. Create a new plan instead.',
      { code: 'PLAN_IN_USE', errors: Object.fromEntries(touched.map((f) => [f, 'Locked: this plan is in use.'])) }
    );
  }

  const updated = await Plan.findOneAndUpdate(
    { _id: plan._id, status: plan.status },
    { $set: { ...input, updatedBy: access.userId } },
    { new: true, runValidators: true }
  ).lean();
  if (!updated) throw AppError.conflict('This plan was changed by someone else. Reload and try again.', { code: 'STALE_PLAN' });
  return toPlanDTO(updated, await loadPlanEntitlementRows(updated._id), { includeAdminFields: true, inUse });
};

const setPlanEntitlements = async (access, id, body) => {
  assertCan(access, PERMISSIONS.PLAN_MANAGE);
  const plan = await loadPlanOr404(id);
  if (plan.status === PLAN_STATUS.ARCHIVED) {
    throw AppError.conflict('An archived plan is read-only.', { code: 'PLAN_ARCHIVED' });
  }
  const { entitlements } = parse(entitlementsBodySchema, body);
  const rows = parseEntitlementInput(entitlements);

  await replacePlanEntitlements(plan._id, rows);
  await Plan.updateOne({ _id: plan._id }, { $set: { updatedBy: access.userId } });
  const fresh = await Plan.findById(plan._id).lean();
  return toPlanDTO(fresh, await loadPlanEntitlementRows(plan._id), { includeAdminFields: true, inUse: await isPlanInUse(plan._id) });
};

const changePlanStatus = async (access, action, id) => {
  assertCan(access, PERMISSIONS.PLAN_MANAGE);
  const rule = PLAN_ACTIONS[action];
  if (!rule) throw AppError.badRequest('Unknown plan action.');
  const plan = await loadPlanOr404(id);

  if (!canTransitionPlan(action, plan.status)) {
    throw AppError.conflict(`A ${plan.status} plan cannot be ${rule.verb}.`, { code: 'INVALID_TRANSITION' });
  }
  const rows = await loadPlanEntitlementRows(plan._id);
  if (action === 'activate' && rows.length === 0) {
    throw AppError.conflict('Define at least one entitlement before activating this plan.', { code: 'PLAN_INCOMPLETE' });
  }

  const updated = await Plan.findOneAndUpdate(
    { _id: plan._id, status: plan.status },
    { $set: { status: rule.to, updatedBy: access.userId } },
    { new: true, runValidators: true }
  ).lean();
  if (!updated) throw AppError.conflict('This plan was changed by someone else. Reload and try again.', { code: 'STALE_PLAN' });
  return toPlanDTO(updated, rows, { includeAdminFields: true, inUse: await isPlanInUse(plan._id) });
};

module.exports = {
  getCatalog,
  listPlans,
  getPlan,
  createPlan,
  updatePlan,
  setPlanEntitlements,
  changePlanStatus,
  // shared with the subscription service
  toPlanDTO,
  isPlanInUse,
};
