// Module 07 / Sprint 10 — defence in depth: the ROUTE gate and the SERVICE check each refuse on their own.
//
// The HTTP matrix (subscription.authorization-matrix) proves that a caller without a permission is refused — but with two
// independent gates in front of the data, removing ONE of them is invisible over HTTP. These tests call each layer directly:
//
//   • requirePermission(...)            the route-level gate, with a fake request
//   • every exported service function   called with an AccessContext of a role that lacks the permission → 403, nothing changes
//
// so a missing check in either layer is caught even while the other still covers for it.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { loadAccessContext } = src('authorization/accessContext');
const { ROLES } = src('authorization/roles');
const { requirePermission } = src('middleware/access.middleware');
const subscriptionService = src('services/subscription.service');
const planChangeService = src('services/subscriptionPlanChange.service');
const eventsService = src('services/subscriptionEvents.service');
const entitlementView = src('services/entitlementView.service');
const planService = src('services/plan.service');

let w;
let plan;
let other;
let access; // actor name → real AccessContext (resolved from the database, exactly as resolveAccess does)

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  plan = await createPlan({ code: 'GROWTH', trialDays: 14 }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  other = await createPlan({ code: 'PRO', trialDays: 14 }, { 'branches.max': 9, 'students.max': 900, 'tutors.max': 90, 'admins.max': 90 });
  await provisionSubscription(w.A._id, plan);
  access = {
    superAdmin: await loadAccessContext(w.superAdmin, w.A._id),
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id),
    adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
    tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
    studentA1: await loadAccessContext(w.studentA1, w.A._id),
    parentA1: await loadAccessContext(w.parentA1, w.A._id),
  };
});

const ACTORS = ['superAdmin', 'ownerA', 'adminA1', 'adminNoBranch', 'tutorA1', 'studentA1', 'parentA1'];
// who holds each permission — written from the documented rules (AUTHORIZATION.md §2)
const HOLDERS = {
  'plan.read': ['superAdmin', 'ownerA'],
  'plan.manage': ['superAdmin'],
  'subscription.read': ['superAdmin', 'ownerA'],
  'subscription.manage': ['superAdmin'],
  'subscription.start_trial': ['superAdmin', 'ownerA'],
  'subscription.cancel': ['superAdmin', 'ownerA'],
  'subscription.request_change': ['ownerA'],
  'entitlement.read': ACTORS,
};
const CANONICAL = {
  superAdmin: ROLES.SUPER_ADMIN,
  ownerA: ROLES.INSTITUTE_ADMIN,
  adminA1: ROLES.BRANCH_ADMIN,
  adminNoBranch: ROLES.BRANCH_ADMIN,
  tutorA1: ROLES.TUTOR,
  studentA1: ROLES.STUDENT,
  parentA1: ROLES.PARENT,
};

const snapshot = async () =>
  JSON.stringify([
    await Plan.find({}).sort({ _id: 1 }).lean(),
    await PlanEntitlement.find({}).sort({ _id: 1 }).lean(),
    await Subscription.find({}).unscoped().sort({ _id: 1 }).lean(),
    await SubscriptionEvent.collection.find({}).sort({ _id: 1 }).toArray(),
  ]);

describe('the route gate: requirePermission', () => {
  for (const [permission, holders] of Object.entries(HOLDERS)) {
    test(`${permission}: exactly ${holders.join(', ')} pass`, () => {
      for (const actor of ACTORS) {
        let outcome;
        requirePermission(permission)({ access: { role: CANONICAL[actor] } }, {}, (err) => {
          outcome = err;
        });
        if (holders.includes(actor)) assert.equal(outcome, undefined, `${actor} should pass`);
        else assert.ok(outcome && outcome.statusCode === 403, `${actor} should be refused`);
      }
    });
  }

  test('without an access context it is 401, and an unknown permission refuses everyone', () => {
    let outcome;
    requirePermission('plan.read')({}, {}, (err) => {
      outcome = err;
    });
    assert.equal(outcome.statusCode, 401);
    for (const actor of ACTORS) {
      requirePermission('plan.destroy')({ access: { role: CANONICAL[actor] } }, {}, (err) => {
        outcome = err;
      });
      assert.equal(outcome.statusCode, 403, actor);
    }
  });
});

describe('the service layer: every exported function authorizes by itself', () => {
  // [label, permission, call(access)]. Arguments are valid, so a refusal can only come from the authorization check.
  // (The closures read plan / other when they RUN, after beforeEach has created them.)
  const CALLS = [
    ['subscription.getCurrentSubscription', 'subscription.read', (a) => subscriptionService.getCurrentSubscription(a)],
    ['subscription.startTrial', 'subscription.start_trial', (a) => subscriptionService.startTrial(a, { planId: String(plan._id) })],
    ['subscription.assignSubscription', 'subscription.manage', (a) => subscriptionService.assignSubscription(a, { planId: String(plan._id) })],
    ['subscription.activateSubscription', 'subscription.manage', (a) => subscriptionService.activateSubscription(a, {})],
    ['subscription.pauseSubscription', 'subscription.manage', (a) => subscriptionService.pauseSubscription(a, {})],
    ['subscription.markPastDue', 'subscription.manage', (a) => subscriptionService.markPastDue(a, {})],
    ['subscription.renewSubscription', 'subscription.manage', (a) => subscriptionService.renewSubscription(a, {})],
    ['subscription.expireSubscription', 'subscription.manage', (a) => subscriptionService.expireSubscription(a, {})],
    ['subscription.cancelSubscription', 'subscription.cancel', (a) => subscriptionService.cancelSubscription(a, {})],
    ['subscription.revokeCancellation', 'subscription.cancel', (a) => subscriptionService.revokeCancellation(a, {})],
    ['subscription.listSubscriptions', 'subscription.manage', (a) => subscriptionService.listSubscriptions(a, {})],
    ['subscription.listUnsubscribedInstitutes', 'subscription.manage', (a) => subscriptionService.listUnsubscribedInstitutes(a, {})],
    ['planChange.requestPlanChange', 'subscription.request_change', (a) => planChangeService.requestPlanChange(a, { planId: String(other._id) })],
    ['planChange.applyPlanChange', 'subscription.manage', (a) => planChangeService.applyPlanChange(a, { planId: String(other._id) })],
    ['events.getSubscriptionEvents', 'subscription.read', (a) => eventsService.getSubscriptionEvents(a, {})],
    ['entitlementView.getEntitlementsView', 'entitlement.read', (a) => entitlementView.getEntitlementsView(a)],
    ['plan.getCatalog', 'plan.read', (a) => planService.getCatalog(a)],
    ['plan.listPlans', 'plan.read', (a) => planService.listPlans(a, {})],
    ['plan.getPlan', 'plan.read', (a) => planService.getPlan(a, String(plan._id))],
    ['plan.createPlan', 'plan.manage', (a) => planService.createPlan(a, { name: 'Service plan', code: 'SVC', currency: 'INR', priceMinor: 100 })],
    ['plan.updatePlan', 'plan.manage', (a) => planService.updatePlan(a, String(plan._id), { name: 'Renamed' })],
    ['plan.setPlanEntitlements', 'plan.manage', (a) => planService.setPlanEntitlements(a, String(plan._id), { entitlements: { 'branches.max': 99 } })],
    ['plan.changePlanStatus (archive)', 'plan.manage', (a) => planService.changePlanStatus(a, 'archive', String(plan._id))],
    ['plan.changePlanStatus (deactivate)', 'plan.manage', (a) => planService.changePlanStatus(a, 'deactivate', String(plan._id))],
  ];

  test('the table covers every exported function of the subscription and plan services', () => {
    const covered = new Set(CALLS.map(([label]) => label.split(' ')[0]));
    const expected = [
      ...['getCurrentSubscription', 'listSubscriptions', 'listUnsubscribedInstitutes', 'startTrial', 'assignSubscription', 'activateSubscription', 'pauseSubscription', 'markPastDue', 'renewSubscription', 'expireSubscription', 'cancelSubscription', 'revokeCancellation'].map((n) => ['subscription', subscriptionService, n]),
      ...['requestPlanChange', 'applyPlanChange'].map((n) => ['planChange', planChangeService, n]),
      ...['getCatalog', 'listPlans', 'getPlan', 'createPlan', 'updatePlan', 'setPlanEntitlements', 'changePlanStatus'].map((n) => ['plan', planService, n]),
    ];
    for (const [prefix, mod, name] of expected) {
      assert.equal(typeof mod[name], 'function', `${prefix}.${name} no longer exists — update this test`);
      assert.ok(covered.has(`${prefix}.${name}`), `${prefix}.${name} has no authorization test`);
    }
  });

  for (const [label, permission, run] of CALLS) {
    test(`${label}: refused (403, nothing changes) for every role without ${permission}`, async () => {
      const denied = ACTORS.filter((a) => !HOLDERS[permission].includes(a));
      if (denied.length === 0) return; // every role holds entitlement.read; the "no role at all" test below covers its deny-by-default
      const before = await snapshot();
      for (const actor of denied) {
        await assert.rejects(
          () => run(access[actor]),
          (err) => {
            assert.equal(err.statusCode, 403, `${actor} → ${err.statusCode} ${err.message}`);
            return true;
          }
        );
      }
      assert.equal(await snapshot(), before, 'a refused call changed data');
    });
  }

  test('a context with no role at all is refused by every function (deny by default)', async () => {
    const nobody = { ...access.ownerA, role: null, isPlatformAdmin: false, isInstituteWide: false, branchGrants: new Map() };
    for (const [label, , run] of CALLS) {
      await assert.rejects(() => run(nobody), (err) => err.statusCode === 403, label);
    }
  });
});
