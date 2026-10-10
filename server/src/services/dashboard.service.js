// server/src/services/dashboard.service.js
// The dashboard data aggregation layer.   Route → Controller → THIS → existing domain services / models → fixed DTO
//
// Rules this file lives by (docs/modules/module-08/ARCHITECTURE.md):
//   • Every entry point authorizes FIRST (`assertCan`), before reading anything — independently of the route gate.
//   • The institute, role and branch scope come from the AccessContext (built server-side from the authenticated user). The only
//     client-supplied identifier is the optional branch id, which is validated against the caller's tenant AND branch scope.
//   • Subscription state, plan and usage come from the Module 07 services; nothing about them is recomputed here or by the browser.
//   • Every response is a FIXED DTO built field by field (no document is ever spread into a response), so a new column cannot leak.
//   • Counts are aggregates / countDocuments, never "load everything and count"; the number of queries does not grow with the number of
//     branches or institutes (tests/integration/dashboard.performance.test.js).
//   • Nothing is cached: every response is computed for the authenticated caller, so nothing can leak between tenants.
//   • Non-critical sections (subscription, usage, activity) degrade to `available: false` instead of failing the whole page.

const Institute = require('../models/Institute');
const Branch = require('../models/Branch');
const Membership = require('../models/Membership');
const Subscription = require('../models/Subscription');
const Plan = require('../models/Plan');
const AppError = require('../utils/AppError');
const { PERMISSIONS } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const { decide } = require('../authorization/accessContext');
const { resolveEffectiveSettings } = require('../config/localization');
const { SUBSCRIPTION_STATUS: S, EFFECTIVE_STATUSES } = require('../subscription/constants');
const { addDays } = require('../subscription/time');
const clock = require('../subscription/clock');
const { BRANCH_STATUS } = Branch;

const subscriptionService = require('./subscription.service');
const entitlementView = require('./entitlementView.service');
const eventsService = require('./subscriptionEvents.service');
const { loadScopedBranch, assertAllowed } = require('./branch.policy');
const { resolveActiveBranch } = require('./branchContext.service');
const { buildSetupChecklist } = require('./dashboard.checklist');
const { mergeActivity, MAX_ITEMS } = require('./dashboard.activity');
const ROUTES = require('./dashboard.routes');

const OVERVIEW_BRANCHES = 5;
const TRIAL_WARNING_DAYS = 7;

const assertCan = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};

const STATUS_LABELS = Object.freeze({
  [S.TRIALING]: 'Free trial',
  [S.ACTIVE]: 'Active',
  [S.PAST_DUE]: 'Past due',
  [S.PAUSED]: 'Paused',
  [S.CANCELLED]: 'Cancelled',
  [S.EXPIRED]: 'Expired',
});

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const text = (value) => (typeof value === 'string' ? value : '');

/**
 * Run a non-critical section. A failure becomes `fallback` (the section renders as unavailable) and is logged by code only —
 * never with a stack or a message that could carry data — instead of taking the whole dashboard down.
 */
const section = async (name, fn, fallback) => {
  try {
    return await fn();
  } catch (err) {
    console.error(`[dashboard] section "${name}" unavailable (${(err && (err.errorCode || err.name)) || 'error'})`);
    return fallback;
  }
};

// ─── entry: which dashboard applies? ───────────────────────────────────────────
/**
 * Pure: decides from the AccessContext alone. The browser's idea of its role is never consulted.
 * @returns {import('./dashboard.types').DashboardResolution}
 */
const resolveDashboard = (access) => {
  const role = (access && access.role) || null;
  if (!role) return { dashboard: null, path: null, role: null, reason: 'NO_ROLE' };
  if (role === ROLES.SUPER_ADMIN) return { dashboard: 'platform', path: ROUTES.platformDashboard, role, reason: null };
  if (role === ROLES.INSTITUTE_ADMIN) return { dashboard: 'institute', path: ROUTES.instituteDashboard, role, reason: null };
  if (role === ROLES.BRANCH_ADMIN) return { dashboard: 'branch', path: ROUTES.branchDashboard, role, reason: null };
  return { dashboard: null, path: null, role, reason: 'ROLE_NOT_SUPPORTED' };
};

// ─── platform ──────────────────────────────────────────────────────────────────
const countsByKey = (rows, keys) => {
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const { _id, n } of rows) if (Object.hasOwn(out, _id)) out[_id] = n;
  return out;
};
const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);

const INSTITUTE_STATUSES = ['active', 'inactive', 'suspended', 'archived', 'pending'];

/**
 * Platform-level aggregates. COUNTS ONLY — no institute is ever named, listed or described here.
 * The cross-tenant reads below are the explicit, allow-listed bypass of the tenant guard (tests/security/dashboard.rls.test.js);
 * they are reachable only after `dashboard.platform` has been asserted.
 * @param {object} access  the AccessContext of the authenticated caller
 * @returns {Promise<import('./dashboard.types').PlatformDashboard>}
 */
const getPlatformDashboard = async (access) => {
  assertCan(access, PERMISSIONS.DASHBOARD_PLATFORM);
  const now = clock.now();
  const soon = addDays(now, TRIAL_WARNING_DAYS);

  const [instituteRows, branchRows, statusRows, planRows, withoutRows, trialsEndingSoon, pastDue, lapsedTrials, lapsedPeriods, paused] = await Promise.all([
    Institute.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Branch.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).option({ skipTenantScope: true }),
    Subscription.aggregate([{ $match: { status: { $in: [...EFFECTIVE_STATUSES] } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).option({ skipTenantScope: true }),
    Subscription.aggregate([{ $match: { status: { $in: [...EFFECTIVE_STATUSES] } } }, { $group: { _id: '$planId', n: { $sum: 1 } } }]).option({ skipTenantScope: true }),
    Institute.aggregate([
      { $match: { status: { $ne: 'archived' } } },
      {
        $lookup: {
          from: 'subscriptions',
          let: { id: '$_id' },
          pipeline: [{ $match: { $expr: { $and: [{ $eq: ['$instituteId', '$$id'] }, { $in: ['$status', [...EFFECTIVE_STATUSES]] }] } } }, { $limit: 1 }, { $project: { _id: 1 } }],
          as: 'current',
        },
      },
      { $match: { current: { $size: 0 } } },
      { $count: 'n' },
    ]),
    Subscription.countDocuments({ status: S.TRIALING, trialEnd: { $gt: now, $lte: soon } }).unscoped(),
    Subscription.countDocuments({ status: S.PAST_DUE }).unscoped(),
    Subscription.countDocuments({ status: S.TRIALING, trialEnd: { $lte: now } }).unscoped(),
    Subscription.countDocuments({ status: S.ACTIVE, currentPeriodEnd: { $ne: null, $lte: now } }).unscoped(),
    Subscription.countDocuments({ status: S.PAUSED }).unscoped(),
  ]);

  const plans = planRows.length ? await Plan.find({ _id: { $in: planRows.map((r) => r._id) } }).select('code name').lean() : [];
  const planById = new Map(plans.map((p) => [String(p._id), p]));

  const institutes = countsByKey(instituteRows, INSTITUTE_STATUSES);
  const branches = countsByKey(branchRows, [BRANCH_STATUS.ACTIVE, BRANCH_STATUS.SUSPENDED, BRANCH_STATUS.ARCHIVED]);
  const current = countsByKey(statusRows, [S.TRIALING, S.ACTIVE, S.PAST_DUE, S.PAUSED]);
  const withoutSubscription = withoutRows.length ? withoutRows[0].n : 0;
  const lapsed = lapsedTrials + lapsedPeriods;

  const alerts = [];
  const alert = (id, severity, count, message) => count > 0 && alerts.push({ id, severity, count, message, to: ROUTES.platformSubscriptions });
  alert('attention', 'warning', pastDue + lapsed, `${plural(pastDue + lapsed, 'current subscription is', 'current subscriptions are')} past due or lapsed.`);
  alert('trials_ending', 'info', trialsEndingSoon, `${plural(trialsEndingSoon, 'free trial ends', 'free trials end')} within ${TRIAL_WARNING_DAYS} days.`);
  alert('no_subscription', 'info', withoutSubscription, `${plural(withoutSubscription, 'institute has', 'institutes have')} no current subscription.`);
  alert('paused', 'info', paused, `${plural(paused, 'subscription is', 'subscriptions are')} paused.`);

  return {
    generatedAt: now.toISOString(),
    institutes: { total: sum(institutes), byStatus: institutes },
    branches: { total: sum(branches), byStatus: branches },
    subscriptions: {
      current: { total: sum(current), byStatus: current },
      byPlan: planRows
        .map((r) => {
          const plan = planById.get(String(r._id));
          return { code: plan ? plan.code : null, name: plan ? plan.name : 'Unknown plan', count: r.n };
        })
        .sort((a, b) => b.count - a.count || String(a.name).localeCompare(String(b.name))),
      withoutSubscription,
      trialsEndingSoon,
      attention: { pastDue, lapsed, paused },
    },
    alerts,
    quickActions: [
      { id: 'subscriptions', label: 'Review subscriptions', to: ROUTES.platformSubscriptions, enabled: true, reason: null },
      { id: 'plans', label: 'View plans', to: ROUTES.platformPlans, enabled: true, reason: null },
      { id: 'institutes', label: 'View institutes', to: null, enabled: false, reason: 'The institutes screen is not available yet.' },
    ],
  };
};

// ─── institute ─────────────────────────────────────────────────────────────────
const INSTITUTE_FIELDS = 'name legalName slug status contact address';

const loadInstitute = async (access, supplied) => {
  // `req.institute` was loaded for THIS caller by resolveAccess; anything that is not the caller's institute is ignored and reloaded.
  if (supplied && String(supplied._id) === String(access.instituteId)) return supplied;
  const institute = await Institute.findById(access.instituteId).select(INSTITUTE_FIELDS).lean();
  if (!institute) throw AppError.notFound('Institute not found.');
  return institute;
};

const subscriptionSummary = (view) => {
  const s = view.subscription;
  if (!s) return { available: true, hasSubscription: false, status: null, statusLabel: null, plan: null, trial: null, periodEndsAt: null, cancelsAtPeriodEnd: false, denial: view.trialEligible ? { code: 'SUBSCRIPTION_REQUIRED', message: 'You do not have a subscription yet.' } : { code: 'SUBSCRIPTION_REQUIRED', message: 'Your institute does not have an active subscription.' }, trialEligible: Boolean(view.trialEligible) };
  return {
    available: true,
    hasSubscription: true,
    status: s.status,
    statusLabel: STATUS_LABELS[s.status] || s.status,
    plan: s.plan ? { name: s.plan.name, code: s.plan.code } : null,
    trial: s.state.isTrialActive ? { daysLeft: s.state.trialDaysLeft, endsAt: s.trialEnd } : null,
    periodEndsAt: s.currentPeriodEnd || null,
    cancelsAtPeriodEnd: Boolean(s.state.cancelsAtPeriodEnd),
    denial: s.state.denial ? { code: s.state.denial.code, message: s.state.denial.message } : null,
    trialEligible: Boolean(view.trialEligible),
  };
};

const usageSummary = (view) => ({
  available: true,
  active: Boolean(view.active),
  // Limits of a plan nobody can use are not "usage": show nothing rather than a row of zeros.
  items: view.active
    ? view.entitlements
        .filter((e) => e.type === 'number')
        .map((e) => ({
          key: e.key,
          label: e.label,
          unit: e.unit || null,
          limit: e.limit,
          unlimited: e.limit === null,
          used: e.used,
          remaining: e.remaining,
          atLimit: Boolean(e.atLimit),
          measured: e.used !== null,
        }))
    : [],
  denial: view.active ? null : view.denial,
});

/**
 * The caller's own institute. `institute` is the document resolveAccess already loaded for THIS caller; anything that is not the caller's
 * institute is ignored and reloaded.
 * @param {object} access  the AccessContext of the authenticated caller
 * @param {{ institute?: object }} [options]
 * @returns {Promise<import('./dashboard.types').InstituteDashboard>}
 */
const getInstituteDashboard = async (access, { institute: supplied } = {}) => {
  assertCan(access, PERMISSIONS.DASHBOARD_INSTITUTE);
  const now = clock.now();
  const institute = await loadInstitute(access, supplied);
  const tenant = access.instituteId;

  const [branchRows, overviewRows, createdRows, subView, useView, eventPage] = await Promise.all([
    Branch.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]).option({ tenantId: tenant }),
    Branch.find({ status: { $ne: BRANCH_STATUS.ARCHIVED } })
      .byTenant(tenant)
      .select('name code status isHeadOffice phone email address.city address.state')
      .sort({ isHeadOffice: -1, name: 1, _id: 1 })
      .limit(OVERVIEW_BRANCHES)
      .lean(),
    Branch.find({}).byTenant(tenant).select('name createdAt').sort({ createdAt: -1, _id: -1 }).limit(MAX_ITEMS).lean(),
    section('subscription', () => subscriptionService.getCurrentSubscription(access), null),
    section('usage', () => entitlementView.getEntitlementsView(access), null),
    section('activity', () => eventsService.getSubscriptionEvents(access, { page: 1, limit: MAX_ITEMS }), null),
  ]);

  const counts = countsByKey(branchRows, [BRANCH_STATUS.ACTIVE, BRANCH_STATUS.SUSPENDED, BRANCH_STATUS.ARCHIVED]);
  const nonArchived = counts.active + counts.suspended;
  const featured = overviewRows[0] || null;
  const subscription = subView ? subscriptionSummary(subView) : { available: false };
  const usage = useView ? usageSummary(useView) : { available: false };
  const entitled = useView ? useView.active : subView ? Boolean(subView.subscription && subView.subscription.state.isEntitled) : false;

  const address = institute.address || {};
  const checklist = buildSetupChecklist({
    institute,
    branchCount: nonArchived,
    featuredBranch: featured
      ? { id: String(featured._id), isHeadOffice: featured.isHeadOffice, phone: featured.phone, email: featured.email, address: featured.address }
      : null,
    subscription: {
      entitled,
      hasAny: subView ? Boolean(subView.subscription) : false,
      planName: subscription.plan ? subscription.plan.name : null,
      statusLabel: subscription.statusLabel || null,
      trialDaysLeft: subscription.trial ? subscription.trial.daysLeft : null,
    },
  });

  return {
    generatedAt: now.toISOString(),
    institute: {
      id: String(institute._id),
      name: institute.name,
      legalName: text(institute.legalName),
      slug: institute.slug,
      status: institute.status,
      location: address.city || address.state ? { city: text(address.city), state: text(address.state) } : null,
    },
    branches: {
      counts: { total: counts.active + counts.suspended + counts.archived, ...counts },
      overview: overviewRows.map((b) => ({
        id: String(b._id),
        name: b.name,
        code: b.code,
        status: b.status,
        isHeadOffice: Boolean(b.isHeadOffice),
        city: text(b.address && b.address.city),
        state: text(b.address && b.address.state),
      })),
      hasMore: nonArchived > OVERVIEW_BRANCHES,
    },
    subscription,
    usage,
    checklist,
    activity: {
      available: eventPage !== null,
      items: mergeActivity({ subscriptionEvents: eventPage ? eventPage.events : [], branches: createdRows }),
    },
    quickActions: [
      { id: 'branches', label: 'View branches', to: ROUTES.branches, enabled: true, reason: null },
      {
        id: 'new_branch',
        label: 'Create a branch',
        to: ROUTES.branchNew,
        enabled: decide(access, PERMISSIONS.BRANCH_CREATE).allowed && entitled,
        reason: entitled ? null : 'Choose a plan first — creating a branch needs an active subscription.',
      },
      { id: 'subscription', label: 'Review subscription', to: ROUTES.subscription, enabled: decide(access, PERMISSIONS.SUBSCRIPTION_READ).allowed, reason: null },
      { id: 'institute_settings', label: 'Institute settings', to: null, enabled: false, reason: 'Editing the institute profile is not available yet.' },
    ],
  };
};

// ─── branch ────────────────────────────────────────────────────────────────────
const FIRST_BRANCH_ORDER = { isHeadOffice: -1, name: 1, _id: 1 };

/**
 * Which branch does this request show?
 *   1. `branchId` (optional, UNTRUSTED): must be a well-formed id (400) of a branch inside the caller's tenant AND branch scope (404).
 *   2. the server-validated active branch (the switcher cookie is only a hint, re-checked against the caller's real grants);
 *   3. institute-wide roles: the head office, else the first branch.
 * Returns { branch } or { reason } — never a branch the caller could not read.
 */
const pickBranch = async (access, { branchId, hint }) => {
  if (branchId !== undefined && branchId !== null && branchId !== '') {
    if (typeof branchId !== 'string') throw AppError.badRequest('Invalid branch id.', { code: 'VALIDATION_ERROR', errors: { branch: 'Must be a single branch id.' } });
    return { branch: await loadScopedBranch(access, branchId) };
  }
  const active = await resolveActiveBranch(access, hint);
  if (active) return { branch: active };

  if (access.isInstituteWide) {
    const first = await Branch.findOne({ status: { $ne: BRANCH_STATUS.ARCHIVED } }).byTenant(access.instituteId).sort(FIRST_BRANCH_ORDER).lean();
    return first ? { branch: first } : { reason: 'NO_BRANCHES' };
  }
  return { reason: access.branchGrants.size === 0 ? 'NO_BRANCH_ASSIGNED' : 'NO_OPERATIONAL_BRANCH' };
};

const settingLine = (settings, key) => ({ value: settings.effective[key], source: settings.sources[key] });

/**
 * One branch inside the caller's tenant and branch scope (see pickBranch for how it is chosen).
 * @param {object} access  the AccessContext of the authenticated caller
 * @param {{ branchId?: string, hint?: string, institute?: object }} [options]  branchId and hint are UNTRUSTED client input
 * @returns {Promise<import('./dashboard.types').BranchDashboard>}
 */
const getBranchDashboard = async (access, { branchId, hint, institute: supplied } = {}) => {
  assertCan(access, PERMISSIONS.DASHBOARD_BRANCH);
  const now = clock.now();
  const picked = await pickBranch(access, { branchId, hint });

  const instituteDoc = supplied && String(supplied._id) === String(access.instituteId) ? supplied : await Institute.findById(access.instituteId).select('name settings').lean();
  const context = { scope: access.isInstituteWide ? 'institute' : 'branch', institute: instituteDoc ? { name: instituteDoc.name } : null };

  if (!picked.branch) {
    return { generatedAt: now.toISOString(), context, branch: null, reason: picked.reason, configuration: null, team: null, activity: { available: true, items: [] }, quickActions: [] };
  }

  const branch = picked.branch;
  assertAllowed(access, PERMISSIONS.BRANCH_READ, branch); // belt and braces: the decision point itself, on THIS branch

  const canSeeTeam = decide(access, PERMISSIONS.BRANCH_READ_MEMBERS, branch).allowed;
  const teamCount = canSeeTeam
    ? await Membership.countDocuments({ branchIds: branch._id, status: 'active' }).byTenant(access.instituteId)
    : null;

  const settings = resolveEffectiveSettings(instituteDoc && instituteDoc.settings, branch.settings);
  const id = String(branch._id);
  const address = branch.address || {};

  return {
    generatedAt: now.toISOString(),
    context,
    branch: {
      id,
      name: branch.name,
      code: branch.code,
      isHeadOffice: Boolean(branch.isHeadOffice),
      status: branch.status,
      operational: branch.status === BRANCH_STATUS.ACTIVE,
      description: text(branch.description),
      phone: text(branch.phone),
      email: text(branch.email),
      address: { line1: text(address.line1), line2: text(address.line2), city: text(address.city), state: text(address.state), pincode: text(address.pincode), country: text(address.country) },
      createdAt: branch.createdAt,
      updatedAt: branch.updatedAt,
    },
    reason: null,
    configuration: {
      language: settingLine(settings, 'language'),
      timezone: settingLine(settings, 'timezone'),
      currency: settingLine(settings, 'currency'),
    },
    team: teamCount === null ? null : { total: teamCount },
    activity: { available: true, items: mergeActivity({ branches: [branch] }) },
    quickActions: [
      { id: 'view', label: 'View branch', to: ROUTES.branchDetails(id), enabled: true, reason: null },
      { id: 'edit', label: 'Edit branch details', to: ROUTES.branchEdit(id), enabled: decide(access, PERMISSIONS.BRANCH_UPDATE, branch).allowed, reason: decide(access, PERMISSIONS.BRANCH_UPDATE, branch).allowed ? null : 'Not allowed for this branch right now.' },
      { id: 'settings', label: 'Branch settings', to: ROUTES.branchSettings(id), enabled: decide(access, PERMISSIONS.BRANCH_MANAGE_SETTINGS, branch).allowed, reason: decide(access, PERMISSIONS.BRANCH_MANAGE_SETTINGS, branch).allowed ? null : 'Not allowed for this branch right now.' },
      { id: 'members', label: 'Branch team', to: ROUTES.branchMembers(id), enabled: canSeeTeam, reason: canSeeTeam ? null : 'Not allowed.' },
    ],
  };
};

module.exports = { resolveDashboard, getPlatformDashboard, getInstituteDashboard, getBranchDashboard, TRIAL_WARNING_DAYS, OVERVIEW_BRANCHES };
