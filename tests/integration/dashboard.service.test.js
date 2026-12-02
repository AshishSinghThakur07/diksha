// Module 08 / Sprint 02 — the dashboard service layer against a real MongoDB: the numbers are the real numbers, the DTOs have a fixed
// shape, every entry point authorizes by itself, and a failing non-critical section degrades instead of failing the page.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, Branch, Institute, createPlan, createBranch, createInstitute, createUser, createMembership, provisionSubscription } = require('../helpers/factories');
const fs = require('fs');
const path = require('path');
const { src, serverDir } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const clock = src('subscription/clock');
const { addDays } = src('subscription/time');
const { loadAccessContext } = src('authorization/accessContext');
const { ROLES } = src('authorization/roles');
const { recordQueries } = require('../helpers/queryLog');
const { recordEvent } = src('subscription/events');
const dashboard = src('services/dashboard.service');
const subscriptionService = src('services/subscription.service');
const entitlementView = src('services/entitlementView.service');
const eventsService = src('services/subscriptionEvents.service');

const NOW = new Date('2026-06-15T10:00:00.000Z');
let w;
let growth;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  growth = await createPlan({ code: 'GROWTH', name: 'Growth', trialDays: 14 }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  access = {
    superAdmin: await loadAccessContext(w.superAdmin, w.P._id),
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    ownerB: await loadAccessContext(w.ownerB, w.B._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id),
    adminA2: await loadAccessContext(w.adminA2, w.A._id),
    adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
    tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
    studentA1: await loadAccessContext(w.studentA1, w.A._id),
  };
});
afterEach(() => clock.resetClock());

const trialing = (days) => ({ status: 'trialing', trialStart: addDays(NOW, -(14 - days)), trialEnd: addDays(NOW, days), currentPeriodStart: null, currentPeriodEnd: null });
const forbidden = (err) => err.statusCode === 403;

describe('platform dashboard: aggregates only', () => {
  test('counts institutes, branches and subscriptions from the real collections', async () => {
    await provisionSubscription(w.A._id, growth); // active
    await provisionSubscription(w.B._id, growth, trialing(3)); // trial ending in 3 days
    await Institute.updateOne({ _id: w.P._id }, { status: 'suspended' });

    const d = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.deepEqual(d.institutes, { total: 3, byStatus: { active: 2, inactive: 0, suspended: 1, archived: 0, pending: 0 } });
    assert.deepEqual(d.branches, { total: 5, byStatus: { active: 5, suspended: 0, archived: 0 } });
    assert.deepEqual(d.subscriptions.current, { total: 2, byStatus: { trialing: 1, active: 1, past_due: 0, paused: 0 } });
    assert.deepEqual(d.subscriptions.byPlan, [{ code: 'GROWTH', name: 'Growth', count: 2 }]);
    assert.equal(d.subscriptions.trialsEndingSoon, 1);
    assert.equal(d.subscriptions.withoutSubscription, 1); // P (suspended, not archived) has none
    assert.equal(d.generatedAt, NOW.toISOString());
  });

  test('"needs attention" is exclusive: past due, lapsed (awaiting the reconcile job) and paused never overlap', async () => {
    const pro = await createPlan({ code: 'PRO' }, { 'branches.max': 9 });
    await provisionSubscription(w.A._id, growth, { status: 'past_due', currentPeriodStart: addDays(NOW, -40), currentPeriodEnd: addDays(NOW, -10) });
    await provisionSubscription(w.B._id, pro, { status: 'active', currentPeriodStart: addDays(NOW, -40), currentPeriodEnd: addDays(NOW, -1) }); // period ended, not yet recorded
    const extra = await createInstitute();
    await provisionSubscription(extra._id, growth, { status: 'trialing', trialStart: addDays(NOW, -20), trialEnd: addDays(NOW, -2), currentPeriodStart: null, currentPeriodEnd: null }); // trial ended, not yet recorded
    const paused = await createInstitute();
    await provisionSubscription(paused._id, pro, { status: 'paused', pausedAt: NOW });

    const d = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.deepEqual(d.subscriptions.attention, { pastDue: 1, lapsed: 2, paused: 1 });
    assert.deepEqual(d.subscriptions.byPlan.map((p) => `${p.code}:${p.count}`).sort(), ['GROWTH:2', 'PRO:2']);
  });

  test('"trials ending soon" is the window (now, now + 7 days]: not a trial that already ended, not one further out', async () => {
    const trialEndingIn = async (days) => {
      const inst = await createInstitute();
      // every trial starts 5 days before it ends (an ended trial therefore started in the past too)
      await provisionSubscription(inst._id, growth, { status: 'trialing', trialStart: addDays(NOW, days - 5), trialEnd: addDays(NOW, days), currentPeriodStart: null, currentPeriodEnd: null });
    };
    await trialEndingIn(3); // inside
    await trialEndingIn(7); // the boundary is included
    await trialEndingIn(8); // outside: further out
    await trialEndingIn(30);
    await trialEndingIn(-2); // outside: the trial has already ended — that is "lapsed", not "ending soon"

    const d = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.equal(d.subscriptions.trialsEndingSoon, 2);
    assert.equal(d.subscriptions.attention.lapsed, 1, 'the ended trial is counted where it belongs');
    assert.equal(d.subscriptions.current.byStatus.trialing, 5);
  });

  test('alerts exist only for non-zero counts, with a destination that exists', async () => {
    const quiet = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.deepEqual(quiet.alerts.map((a) => a.id), ['no_subscription']); // nobody has a subscription yet
    assert.equal(quiet.alerts[0].count, 3);
    assert.match(quiet.alerts[0].message, /^3 institutes have no current subscription\.$/);

    for (const inst of [w.A, w.B, w.P]) await provisionSubscription(inst._id, growth);
    assert.deepEqual((await dashboard.getPlatformDashboard(access.superAdmin)).alerts, []);

    await Subscription.updateOne({ instituteId: w.A._id }, { status: 'past_due' }).byTenant(w.A._id);
    const alerts = (await dashboard.getPlatformDashboard(access.superAdmin)).alerts;
    assert.deepEqual(alerts.map((a) => [a.id, a.severity, a.count]), [['attention', 'warning', 1]]);
    assert.match(alerts[0].message, /^1 current subscription is past due or lapsed\.$/);
    assert.ok(alerts.every((a) => a.to === '/platform/subscriptions'));
  });

  test('archived institutes and ended subscriptions are not "without a subscription" noise', async () => {
    await Institute.updateOne({ _id: w.P._id }, { status: 'archived' });
    await provisionSubscription(w.A._id, growth);
    await provisionSubscription(w.B._id, growth, { status: 'expired', endedAt: addDays(NOW, -1), currentPeriodStart: addDays(NOW, -40), currentPeriodEnd: addDays(NOW, -10) });
    const d = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.equal(d.subscriptions.withoutSubscription, 1); // B ended → no *current* subscription; P is archived → ignored
    assert.equal(d.subscriptions.current.total, 1);
  });

  test('an empty platform is real zeros, not an error', async () => {
    await db.clear();
    const lonely = await createInstitute({ name: 'Only' });
    const admin = await createUser(lonely._id, 'super_admin');
    const d = await dashboard.getPlatformDashboard(await loadAccessContext(admin, lonely._id));
    assert.equal(d.institutes.total, 1);
    assert.equal(d.branches.total, 0);
    assert.equal(d.subscriptions.current.total, 0);
    assert.deepEqual(d.subscriptions.byPlan, []);
  });

  test('no institute is named, listed or described — only counts', async () => {
    await provisionSubscription(w.A._id, growth);
    const text = JSON.stringify(await dashboard.getPlatformDashboard(access.superAdmin));
    for (const secret of ['Institute A', 'Institute B', 'institute-a', 'institute-b', String(w.A._id), String(w.B._id), String(w.a1._id), 'A Main', 'owner', '@example.test']) {
      assert.ok(!text.includes(secret), `the platform dashboard leaked "${secret}"`);
    }
  });

  test('the DTO has exactly the documented shape', async () => {
    const d = await dashboard.getPlatformDashboard(access.superAdmin);
    assert.deepEqual(Object.keys(d).sort(), ['alerts', 'branches', 'generatedAt', 'institutes', 'quickActions', 'subscriptions']);
    assert.deepEqual(Object.keys(d.subscriptions).sort(), ['attention', 'byPlan', 'current', 'trialsEndingSoon', 'withoutSubscription']);
    assert.deepEqual(d.quickActions.map((q) => [q.id, q.to, q.enabled]), [
      ['subscriptions', '/platform/subscriptions', true], ['plans', '/platform/plans', true], ['institutes', '/platform/institutes', true],
    ]);
  });

  test('refused for everyone but the platform administrator, before anything is read', async () => {
    for (const who of ['ownerA', 'adminA1', 'tutorA1', 'studentA1']) {
      await assert.rejects(() => dashboard.getPlatformDashboard(access[who]), forbidden, who);
    }
    await assert.rejects(() => dashboard.getPlatformDashboard(null), forbidden);
    await assert.rejects(() => dashboard.getPlatformDashboard({ ...access.ownerA, isPlatformAdmin: true }), forbidden); // the flag alone is not a permission
  });
});

describe('institute dashboard', () => {
  test('identity, branches and the checklist of a freshly signed-up institute (no plan yet)', async () => {
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.equal(d.institute.name, 'Institute A');
    assert.equal(d.institute.slug, 'institute-a');
    assert.equal(d.institute.status, 'active');
    assert.equal(d.institute.location, null); // nothing stored → nothing shown
    assert.deepEqual(d.branches.counts, { total: 3, active: 3, suspended: 0, archived: 0 });
    assert.deepEqual(d.branches.overview.map((b) => b.name), ['A Main', 'A North', 'A South']); // head office first, then by name
    assert.equal(d.branches.overview[0].isHeadOffice, true);
    assert.equal(d.branches.hasMore, false);

    assert.equal(d.subscription.hasSubscription, false);
    assert.equal(d.subscription.denial.code, 'SUBSCRIPTION_REQUIRED');
    assert.equal(d.subscription.trialEligible, true);
    assert.deepEqual(d.usage.items, []); // no plan → no limits to show
    assert.equal(d.usage.active, false);

    const keys = d.checklist.items.map((i) => `${i.key}:${i.status}`);
    assert.deepEqual(keys, ['subscription:incomplete', 'first_branch:complete', 'branch_details:incomplete', 'institute_profile:incomplete', 'institute_contact:incomplete']);
    assert.deepEqual(d.checklist.items[0].action, { label: 'Start a free trial', to: '/dashboard/subscription' });
  });

  test('subscription summary and usage come from the Module 07 services', async () => {
    await provisionSubscription(w.A._id, growth);
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.deepEqual(d.subscription, {
      available: true, hasSubscription: true, status: 'active', statusLabel: 'Active',
      plan: { name: 'Growth', code: 'GROWTH' }, trial: null,
      periodEndsAt: d.subscription.periodEndsAt, cancelsAtPeriodEnd: false, denial: null, trialEligible: false,
    });
    assert.ok(new Date(d.subscription.periodEndsAt) > NOW);
    const byKey = Object.fromEntries(d.usage.items.map((i) => [i.key, i]));
    assert.deepEqual(byKey['branches.max'], { key: 'branches.max', label: 'Branches', unit: 'branches', limit: 5, unlimited: false, used: 3, remaining: 2, atLimit: false, measured: true });
    assert.equal(byKey['admins.max'].used, 4); // owner + three branch admins
    assert.equal(byKey['storage.max'].measured, true);
    assert.equal(byKey['storage.max'].used, 0);
    assert.equal(d.usage.active, true);
    assert.equal(d.checklist.items[0].status, 'complete');
    assert.equal(d.checklist.items[0].evidence, 'Growth · Active');
  });

  test('a running trial reports its days from the server clock; a scheduled cancellation is visible', async () => {
    await provisionSubscription(w.A._id, growth, { ...trialing(9), cancelAtPeriodEnd: false });
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.equal(d.subscription.status, 'trialing');
    assert.equal(d.subscription.statusLabel, 'Free trial');
    assert.equal(d.subscription.trial.daysLeft, 9);
    assert.equal(d.checklist.items[0].evidence, 'Growth · Free trial · 9 days left');
    clock.setClock(() => addDays(NOW, 10)); // time passes with no write
    // (a fresh AccessContext: the subscription context is memoized per request, i.e. per AccessContext object)
    const later = await dashboard.getInstituteDashboard(await loadAccessContext(w.ownerA, w.A._id));
    assert.equal(later.subscription.status, 'expired');
    assert.equal(later.subscription.denial.code, 'TRIAL_EXPIRED');
    assert.deepEqual(later.usage.items, []);
    assert.equal(later.checklist.items[0].status, 'incomplete');
    assert.equal(later.checklist.items[0].action.label, 'Review your plan');
  });

  test('a subscription at its limit says so; archived branches stay out of the overview but in the counts', async () => {
    await provisionSubscription(w.A._id, await createPlan({ code: 'TINY' }, { 'branches.max': 3, 'students.max': 9, 'tutors.max': 9, 'admins.max': 9 }));
    await Branch.updateOne({ _id: w.a3._id }, { status: 'archived' }).byTenant(w.A._id);
    await Branch.updateOne({ _id: w.a2._id }, { status: 'suspended' }).byTenant(w.A._id);
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.deepEqual(d.branches.counts, { total: 3, active: 1, suspended: 1, archived: 1 });
    assert.deepEqual(d.branches.overview.map((b) => b.name), ['A Main', 'A North']);
    const branches = d.usage.items.find((i) => i.key === 'branches.max');
    assert.deepEqual([branches.used, branches.remaining, branches.atLimit], [2, 1, false]); // archived does not count against the plan
  });

  test('the overview is capped and says there is more', async () => {
    for (let i = 0; i < 6; i += 1) await createBranch(w.A._id, { name: `Extra ${i}`, code: `EX${i}`, slug: `extra-${i}` });
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.equal(d.branches.overview.length, 5);
    assert.equal(d.branches.hasMore, true);
    assert.equal(d.branches.counts.total, 9);
  });

  test('activity merges real subscription history and branch creation, newest first, at most ten', async () => {
    const sub = await provisionSubscription(w.A._id, growth);
    await recordEvent({ instituteId: w.A._id, subscriptionId: sub._id, type: 'SUBSCRIPTION_ACTIVATED', toStatus: 'active', toPlanId: growth._id });
    await Branch.updateOne({ _id: w.a1._id }, { createdAt: addDays(NOW, -30) }).byTenant(w.A._id).setOptions({ overwriteImmutable: true, timestamps: false });
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.equal(d.activity.available, true);
    assert.ok(d.activity.items.length >= 4 && d.activity.items.length <= 10);
    assert.deepEqual(d.activity.items.map((i) => i.at), [...d.activity.items.map((i) => i.at)].sort().reverse());
    const types = d.activity.items.map((i) => i.type);
    assert.ok(types.includes('SUBSCRIPTION_ACTIVATED') && types.includes('BRANCH_CREATED'));
  });

  test('another institute never appears: not its branches, activity, subscription or counts', async () => {
    await provisionSubscription(w.B._id, growth);
    await recordEvent({ instituteId: w.B._id, subscriptionId: (await Subscription.findOne({}).byTenant(w.B._id))._id, type: 'TRIAL_STARTED', toStatus: 'trialing', toPlanId: growth._id, reason: 'B-PRIVATE-NOTE' });
    const text = JSON.stringify(await dashboard.getInstituteDashboard(access.ownerA));
    for (const leak of ['Institute B', 'institute-b', String(w.B._id), String(w.b1._id), 'B Main', 'B East', 'B-PRIVATE-NOTE', 'GROWTH']) assert.ok(!text.includes(leak), `leaked ${leak}`);
    const b = await dashboard.getInstituteDashboard(access.ownerB);
    assert.deepEqual(b.branches.overview.map((x) => x.name), ['B Main', 'B East']);
    assert.equal(b.branches.counts.total, 2);
  });

  test('a supplied institute document that is not the caller\'s is ignored', async () => {
    const foreign = await Institute.findById(w.B._id);
    const d = await dashboard.getInstituteDashboard(access.ownerA, { institute: foreign });
    assert.equal(d.institute.name, 'Institute A');
  });

  test('the DTO has exactly the documented shape, and quick actions point at known destinations', async () => {
    await provisionSubscription(w.A._id, growth);
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    assert.deepEqual(Object.keys(d).sort(), ['activity', 'branches', 'checklist', 'generatedAt', 'institute', 'quickActions', 'subscription', 'usage']);
    assert.deepEqual(Object.keys(d.institute).sort(), ['id', 'legalName', 'location', 'name', 'slug', 'status']);
    assert.deepEqual(d.quickActions.map((q) => [q.id, q.to, q.enabled]), [
      ['branches', '/dashboard/branches', true], ['new_branch', '/dashboard/branches/new', true], ['subscription', '/dashboard/subscription', true], ['institute_settings', null, false],
    ]);
    // no pricing, no billing period beyond the end date, no ids of plans or subscriptions, no audit fields
    const text = JSON.stringify(d);
    for (const bad of ['priceMinor', 'priceFormatted', 'currency', 'createdBy', 'updatedBy', 'subscriptionId', 'planId', '__v']) assert.ok(!text.includes(bad), bad);
  });

  test('"Create a branch" is disabled with a reason until the plan allows it', async () => {
    const d = await dashboard.getInstituteDashboard(access.ownerA);
    const q = d.quickActions.find((x) => x.id === 'new_branch');
    assert.equal(q.enabled, false);
    assert.match(q.reason, /Choose a plan first/);
  });

  test('refused for every other role, before anything is read', async () => {
    for (const who of ['superAdmin', 'adminA1', 'tutorA1', 'studentA1']) {
      await assert.rejects(() => dashboard.getInstituteDashboard(access[who]), forbidden, who);
    }
    await assert.rejects(() => dashboard.getInstituteDashboard(null), forbidden);
  });

  describe('non-critical sections degrade instead of failing the page', () => {
    const originalError = console.error;
    beforeEach(() => { console.error = () => {}; });
    afterEach(() => { console.error = originalError; });

    const breaking = (target, name) => async () => {
      const original = target[name];
      target[name] = async () => { throw new Error('SECRET internal failure with a stack'); };
      try {
        return await dashboard.getInstituteDashboard(access.ownerA);
      } finally {
        target[name] = original;
      }
    };

    test('subscription unavailable', async () => {
      const d = await breaking(subscriptionService, 'getCurrentSubscription')();
      assert.deepEqual(d.subscription, { available: false });
      assert.equal(d.branches.counts.total, 3); // everything else still renders
      assert.ok(!JSON.stringify(d).includes('SECRET'));
    });

    test('usage unavailable', async () => {
      const d = await breaking(entitlementView, 'getEntitlementsView')();
      assert.deepEqual(d.usage, { available: false });
      assert.equal(d.subscription.available, true);
    });

    test('activity unavailable', async () => {
      const d = await breaking(eventsService, 'getSubscriptionEvents')();
      assert.equal(d.activity.available, false);
      assert.ok(d.activity.items.every((i) => i.source === 'branch')); // the branch part is still true
    });
  });
});

describe('branch dashboard', () => {
  test('an institute administrator defaults to the head office and may name any branch of the institute', async () => {
    const d = await dashboard.getBranchDashboard(access.ownerA);
    assert.equal(d.branch.name, 'A Main');
    assert.equal(d.branch.isHeadOffice, true);
    assert.equal(d.context.scope, 'institute');
    assert.equal(d.context.institute.name, 'Institute A');
    assert.equal((await dashboard.getBranchDashboard(access.ownerA, { branchId: String(w.a3._id) })).branch.name, 'A South');
  });

  test('the active-branch hint is validated: an in-scope hint is followed, anything else is ignored', async () => {
    assert.equal((await dashboard.getBranchDashboard(access.ownerA, { hint: String(w.a2._id) })).branch.name, 'A North');
    assert.equal((await dashboard.getBranchDashboard(access.ownerA, { hint: String(w.b1._id) })).branch.name, 'A Main'); // another tenant's branch: ignored
    assert.equal((await dashboard.getBranchDashboard(access.ownerA, { hint: 'not-an-id' })).branch.name, 'A Main');
    assert.equal((await dashboard.getBranchDashboard(access.adminA1, { hint: String(w.a2._id) })).branch.name, 'A Main'); // outside their grants: ignored
  });

  test('a branch administrator sees only their own branch; a sibling or another tenant\'s branch is a 404', async () => {
    assert.equal((await dashboard.getBranchDashboard(access.adminA1)).branch.name, 'A Main');
    assert.equal((await dashboard.getBranchDashboard(access.adminA2)).branch.name, 'A North');
    for (const id of [w.a2._id, w.b1._id, '64b64b64b64b64b64b64b64b']) {
      await assert.rejects(() => dashboard.getBranchDashboard(access.adminA1, { branchId: String(id) }), (e) => e.statusCode === 404, String(id));
    }
    for (const bad of ['nope', '123', '{"$ne":1}']) {
      await assert.rejects(() => dashboard.getBranchDashboard(access.adminA1, { branchId: bad }), (e) => e.statusCode === 400, bad);
    }
    await assert.rejects(() => dashboard.getBranchDashboard(access.adminA1, { branchId: { $ne: null } }), (e) => e.statusCode === 400); // not a single id
    assert.equal((await dashboard.getBranchDashboard(access.adminA1, { branchId: '' })).branch.name, 'A Main'); // empty = not supplied
  });

  test('a branch administrator with no usable branch gets an explained empty state, not an error or someone else\'s branch', async () => {
    const none = await dashboard.getBranchDashboard(access.adminNoBranch);
    assert.equal(none.branch, null);
    assert.equal(none.reason, 'NO_BRANCH_ASSIGNED');
    assert.deepEqual(none.quickActions, []);
    assert.equal(none.team, null);

    await Branch.updateOne({ _id: w.a1._id }, { status: 'suspended' }).byTenant(w.A._id);
    const suspended = await dashboard.getBranchDashboard(access.adminA1);
    assert.equal(suspended.branch, null);
    assert.equal(suspended.reason, 'NO_OPERATIONAL_BRANCH');
  });

  test('an institute with no branches has an explained empty state too', async () => {
    const empty = await createInstitute();
    const owner = await createUser(empty._id, 'owner');
    const d = await dashboard.getBranchDashboard(await loadAccessContext(owner, empty._id));
    assert.deepEqual([d.branch, d.reason], [null, 'NO_BRANCHES']);
  });

  test('identity, status and configuration — with where each setting comes from', async () => {
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.language': 'hi' } });
    await Branch.updateOne({ _id: w.a1._id }, { $set: { 'settings.timezone': 'Asia/Dubai', phone: '9876543210', email: 'main@example.test', 'address.city': 'Lucknow', 'address.state': 'Uttar Pradesh' } }).byTenant(w.A._id);
    const d = await dashboard.getBranchDashboard(access.adminA1);
    assert.equal(d.branch.status, 'active');
    assert.equal(d.branch.operational, true);
    assert.equal(d.branch.phone, '9876543210');
    assert.equal(d.branch.address.city, 'Lucknow');
    assert.deepEqual(d.configuration.language, { value: 'hi', source: 'institute' });
    assert.deepEqual(d.configuration.timezone, { value: 'Asia/Dubai', source: 'branch' });
    // every institute stores its settings (with defaults), so an untouched value is reported as the institute's own — 'platform' only
    // appears for an institute document that carries no settings at all
    assert.deepEqual(d.configuration.currency, { value: 'INR', source: 'institute' });
  });

  test('a suspended or archived branch is reported as NOT operational (its status is shown, never papered over)', async () => {
    const open = (status) => Branch.updateOne({ _id: w.a2._id }, { status }).byTenant(w.A._id);
    const read = async () => (await dashboard.getBranchDashboard(access.ownerA, { branchId: String(w.a2._id) })).branch;
    assert.deepEqual([(await read()).status, (await read()).operational], ['active', true]);
    await open('suspended');
    assert.deepEqual([(await read()).status, (await read()).operational], ['suspended', false]);
    await open('archived');
    assert.deepEqual([(await read()).status, (await read()).operational], ['archived', false]);
  });

  test('the team size is withheld by the dashboard\'s own check when the caller lacks branch.read_members — whatever the role table says', async () => {
    const { ROLE_PERMISSIONS } = src('authorization/permissions');
    const held = ROLE_PERMISSIONS[ROLES.BRANCH_ADMIN];
    held.delete('branch.read_members'); // a future role with a dashboard but without team visibility
    try {
      const { ops, result } = await recordQueries(() => dashboard.getBranchDashboard(access.adminA1));
      assert.equal(result.team, null, 'no team size without the permission');
      assert.equal(result.quickActions.find((q) => q.id === 'members').enabled, false);
      assert.ok(!ops.some((o) => o.collection === 'memberships'), 'and the memberships are not even counted');
    } finally {
      held.add('branch.read_members');
    }
    assert.deepEqual((await dashboard.getBranchDashboard(access.adminA1)).team, { total: 4 }, 'restored');
  });

  test('team size counts active memberships of THIS branch only, and only for those who may see the team', async () => {
    const d = await dashboard.getBranchDashboard(access.adminA1);
    assert.deepEqual(d.team, { total: 4 }); // adminA1, tutorA1, studentA1, parentA1
    const north = await dashboard.getBranchDashboard(access.adminA2);
    assert.deepEqual(north.team, { total: 1 });
    // a removed member does not count
    const guest = await createUser(w.A._id, 'teacher');
    await createMembership(guest._id, w.A._id, 'TUTOR', [w.a1._id], { status: 'inactive' });
    assert.deepEqual((await dashboard.getBranchDashboard(access.adminA1)).team, { total: 4 });
    // another tenant's memberships are never counted
    assert.deepEqual((await dashboard.getBranchDashboard(access.ownerA, { branchId: String(w.a3._id) })).team, { total: 0 });
  });

  test('quick actions follow the caller\'s rights on THIS branch', async () => {
    const admin = (await dashboard.getBranchDashboard(access.adminA1)).quickActions;
    const id = String(w.a1._id);
    assert.deepEqual(admin.map((q) => [q.id, q.to, q.enabled]), [
      ['view', `/dashboard/branches/${id}`, true], ['edit', `/dashboard/branches/${id}/edit`, true],
      ['settings', `/dashboard/branches/${id}?tab=settings`, true], ['members', `/dashboard/branches/${id}?tab=members`, true],
    ]);
    // a suspended branch is read-only for a branch administrator (they cannot even select it) but an institute administrator still manages it
    await Branch.updateOne({ _id: w.a2._id }, { status: 'suspended' }).byTenant(w.A._id);
    const owner = (await dashboard.getBranchDashboard(access.ownerA, { branchId: String(w.a2._id) })).quickActions;
    assert.ok(owner.every((q) => q.enabled));
    await Branch.updateOne({ _id: w.a2._id }, { status: 'archived' }).byTenant(w.A._id);
    const archived = (await dashboard.getBranchDashboard(access.ownerA, { branchId: String(w.a2._id) })).quickActions;
    // an archived branch is read-only (no edit, no settings change) but can still be viewed and its team listed
    assert.deepEqual(archived.map((q) => [q.id, q.enabled]), [['view', true], ['edit', false], ['settings', false], ['members', true]]);
  });

  test('activity is the creation of the branch — the only fact the data can prove', async () => {
    const d = await dashboard.getBranchDashboard(access.adminA1);
    assert.deepEqual(d.activity.items.map((i) => [i.source, i.type]), [['branch', 'BRANCH_CREATED']]);
  });

  test('no institute-wide information and no internals: no subscription, no counts of other branches, no audit fields', async () => {
    await provisionSubscription(w.A._id, growth);
    const d = await dashboard.getBranchDashboard(access.adminA1);
    assert.deepEqual(Object.keys(d).sort(), ['activity', 'branch', 'configuration', 'context', 'generatedAt', 'quickActions', 'reason', 'team']);
    assert.deepEqual(Object.keys(d.context.institute), ['name']);
    const text = JSON.stringify(d);
    for (const bad of ['A North', 'A South', 'GROWTH', 'Growth', 'subscription', 'createdBy', 'updatedBy', 'instituteId', 'slug', 'priceMinor', String(w.A._id), String(w.a2._id)]) assert.ok(!text.includes(bad), `leaked ${bad}`);
  });

  test('refused for roles without dashboard.branch (platform administrator included)', async () => {
    for (const who of ['superAdmin', 'tutorA1', 'studentA1']) {
      await assert.rejects(() => dashboard.getBranchDashboard(access[who]), forbidden, who);
    }
    await assert.rejects(() => dashboard.getBranchDashboard(null), forbidden);
  });
});

describe('the JSDoc typedefs ARE the DTOs (services/dashboard.types.js)', () => {
  // The project is plain JavaScript, so the typed contract is a set of JSDoc typedefs. This test makes them binding: each typedef must list
  // EXACTLY the keys of the real response, and every typedef must be exercised — so a field added to a DTO (or a typedef left behind) fails here.
  const parseTypedefs = () => {
    const code = fs.readFileSync(path.join(serverDir, 'src', 'services', 'dashboard.types.js'), 'utf8');
    const defs = {};
    for (const m of code.matchAll(/@typedef \{Object\} (\w+)([\s\S]*?)\*\//g)) {
      defs[m[1]] = [...m[2].matchAll(/@property \{[^}]*\} (\w+)/g)].map((p) => p[1]).sort();
    }
    return defs;
  };

  test('platform, institute and branch responses match their typedefs, nested shapes included', async () => {
    const defs = parseTypedefs();
    assert.ok(Object.keys(defs).length >= 25, `parsed only ${Object.keys(defs).length} typedefs`);
    const used = new Set();
    const is = (name, value, where) => {
      assert.ok(defs[name], `no typedef ${name}`);
      assert.ok(value && typeof value === 'object', `${where}: nothing to compare against ${name}`);
      assert.deepEqual(Object.keys(value).sort(), defs[name], `${where}: typedef ${name} and the real keys differ`);
      used.add(name);
    };

    await provisionSubscription(w.A._id, growth);
    await provisionSubscription(w.B._id, growth);

    const p = await dashboard.getPlatformDashboard(access.superAdmin);
    is('PlatformDashboard', p, 'platform');
    is('CountsByStatus', p.institutes, 'platform.institutes');
    is('CountsByStatus', p.branches, 'platform.branches');
    is('PlatformSubscriptions', p.subscriptions, 'platform.subscriptions');
    is('CountsByStatus', p.subscriptions.current, 'platform.subscriptions.current');
    is('PlanCount', p.subscriptions.byPlan[0], 'platform.subscriptions.byPlan[0]');
    is('SubscriptionAttention', p.subscriptions.attention, 'platform.subscriptions.attention');
    is('PlatformAlert', p.alerts[0], 'platform.alerts[0]'); // the platform institute has no subscription, so there is an alert
    is('QuickAction', p.quickActions[0], 'platform.quickActions[0]');

    const i = await dashboard.getInstituteDashboard(access.ownerA);
    is('InstituteDashboard', i, 'institute');
    is('InstituteIdentity', i.institute, 'institute.institute');
    is('InstituteBranches', i.branches, 'institute.branches');
    is('BranchCounts', i.branches.counts, 'institute.branches.counts');
    is('BranchOverviewItem', i.branches.overview[0], 'institute.branches.overview[0]');
    is('SubscriptionSummary', i.subscription, 'institute.subscription');
    is('UsageSummary', i.usage, 'institute.usage');
    is('UsageItem', i.usage.items[0], 'institute.usage.items[0]');
    is('Checklist', i.checklist, 'institute.checklist');
    is('ChecklistItem', i.checklist.items[0], 'institute.checklist.items[0]');
    is('ChecklistProgress', i.checklist.progress, 'institute.checklist.progress');
    is('ChecklistAction', i.checklist.items.find((item) => item.action).action, 'institute.checklist action');
    is('Activity', i.activity, 'institute.activity');
    is('ActivityItem', i.activity.items[0], 'institute.activity.items[0]');
    is('QuickAction', i.quickActions[0], 'institute.quickActions[0]');

    const b = await dashboard.getBranchDashboard(access.adminA1);
    is('BranchDashboard', b, 'branch');
    is('BranchContext', b.context, 'branch.context');
    is('BranchDetails', b.branch, 'branch.branch');
    is('BranchAddress', b.branch.address, 'branch.branch.address');
    is('BranchConfiguration', b.configuration, 'branch.configuration');
    is('SettingLine', b.configuration.language, 'branch.configuration.language');
    is('BranchTeam', b.team, 'branch.team');
    // the explained empty state has the same top-level keys
    const empty = await dashboard.getBranchDashboard(await loadAccessContext(await createUser(w.A._id, 'admin'), w.A._id));
    assert.equal(empty.branch, null);
    is('BranchDashboard', empty, 'branch (empty state)');

    is('DashboardResolution', dashboard.resolveDashboard(access.ownerA), 'resolver');

    assert.deepEqual([...used].sort(), Object.keys(defs).sort(), 'a typedef that no response uses is stale (or this test misses a DTO)');
  });

  test('the unavailable variants are the documented { available: false } and nothing else', async () => {
    const original = subscriptionService.getCurrentSubscription;
    subscriptionService.getCurrentSubscription = async () => { throw new Error('boom'); };
    try {
      const d = await dashboard.getInstituteDashboard(access.ownerA);
      assert.deepEqual(d.subscription, { available: false });
    } finally {
      subscriptionService.getCurrentSubscription = original;
    }
  });
});
