// Module 08 / Sprint 02 — the pure parts of the dashboard layer: the dashboard resolver, the setup checklist and the activity feed.
// No database: these are functions of their inputs, which is what makes them trustworthy to refresh and to test.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { resolveDashboard } = src('services/dashboard.service');
const { buildSetupChecklist, CHECKLIST_KEYS } = src('services/dashboard.checklist');
const { mergeActivity, fromSubscriptionEvent, fromBranchCreation, SUBSCRIPTION_TITLES, MAX_ITEMS } = src('services/dashboard.activity');
const { EVENT_TYPES } = src('models/SubscriptionEvent');
const { ROLES } = src('authorization/roles');
const ROUTES = src('services/dashboard.routes');

describe('resolveDashboard: the server decides from the AccessContext alone', () => {
  test('each administrator role maps to exactly one dashboard', () => {
    assert.deepEqual(resolveDashboard({ role: ROLES.SUPER_ADMIN }), { dashboard: 'platform', path: '/platform/dashboard', role: ROLES.SUPER_ADMIN, reason: null });
    assert.deepEqual(resolveDashboard({ role: ROLES.INSTITUTE_ADMIN }), { dashboard: 'institute', path: '/institute/dashboard', role: ROLES.INSTITUTE_ADMIN, reason: null });
    assert.deepEqual(resolveDashboard({ role: ROLES.BRANCH_ADMIN }), { dashboard: 'branch', path: '/branch/dashboard', role: ROLES.BRANCH_ADMIN, reason: null });
  });

  test('tutors, students and parents get no administrator dashboard', () => {
    for (const role of [ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(resolveDashboard({ role }), { dashboard: null, path: null, role, reason: 'ROLE_NOT_SUPPORTED' });
    }
  });

  test('no role, unknown role or no context at all resolves to nothing (deny by default)', () => {
    for (const access of [null, undefined, {}, { role: null }, { role: '' }]) {
      const result = resolveDashboard(access);
      assert.equal(result.dashboard, null);
      assert.equal(result.path, null);
      assert.equal(result.reason, 'NO_ROLE');
    }
    // an unrecognized role string is not an administrator either
    for (const role of ['root', 'admin', 'owner', 'constructor', '__proto__', 'SUPER_ADMIN ']) {
      assert.equal(resolveDashboard({ role }).dashboard, null, role);
    }
  });

  test('the paths are the ones the registry knows', () => {
    assert.equal(resolveDashboard({ role: ROLES.SUPER_ADMIN }).path, ROUTES.platformDashboard);
    assert.equal(resolveDashboard({ role: ROLES.INSTITUTE_ADMIN }).path, ROUTES.instituteDashboard);
    assert.equal(resolveDashboard({ role: ROLES.BRANCH_ADMIN }).path, ROUTES.branchDashboard);
  });
});

describe('setup checklist: persisted facts in, evidence-backed checklist out', () => {
  const entitled = { entitled: true, hasAny: true, planName: 'Growth', statusLabel: 'Active', trialDaysLeft: null };
  const none = { entitled: false, hasAny: false };
  const fullInstitute = { legalName: 'Bright Future Pvt Ltd', address: { line1: '1 Main Rd', city: 'Delhi', state: 'Delhi', pincode: '110001' }, contact: { phone: '9876543210', email: '' } };
  const bareInstitute = { legalName: '', address: {}, contact: {} };
  const branch = (extra = {}) => ({ id: 'b'.repeat(24), isHeadOffice: true, phone: '', email: '', address: { city: '' }, ...extra });
  const byKey = (list) => Object.fromEntries(list.items.map((i) => [i.key, i]));

  test('always the same five items, in a fixed order, each with the full shape', () => {
    const list = buildSetupChecklist({ institute: bareInstitute, branchCount: 0, featuredBranch: null, subscription: none });
    assert.deepEqual(list.items.map((i) => i.key), CHECKLIST_KEYS);
    for (const item of list.items) {
      assert.deepEqual(Object.keys(item).sort(), ['action', 'available', 'description', 'evidence', 'key', 'status', 'title', 'unavailableReason']);
      assert.ok(['complete', 'incomplete'].includes(item.status));
    }
  });

  test('a brand-new institute (signup): only the plan and the first branch are actionable', () => {
    const list = buildSetupChecklist({ institute: bareInstitute, branchCount: 0, featuredBranch: null, subscription: none });
    const k = byKey(list);
    assert.equal(k.subscription.status, 'incomplete');
    assert.deepEqual(k.subscription.action, { label: 'Start a free trial', to: ROUTES.subscription });
    // creating a branch needs a subscription: the action must not lead to a refusal
    assert.deepEqual(k.first_branch.action, { label: 'Choose a plan first', to: ROUTES.subscription });
    assert.match(k.first_branch.description, /active subscription/);
    assert.equal(k.branch_details.available, false);
    assert.equal(k.branch_details.action, null);
    assert.equal(k.institute_profile.available, false);
    assert.equal(k.institute_profile.action, null);
    assert.match(k.institute_profile.unavailableReason, /not available yet/);
    // 2 actionable items, nothing complete
    assert.deepEqual(list.progress, { complete: 0, total: 2, percent: 0 });
  });

  test('with a plan, the first-branch action goes to branch creation', () => {
    const k = byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 0, featuredBranch: null, subscription: entitled }));
    assert.equal(k.subscription.status, 'complete');
    assert.equal(k.subscription.evidence, 'Growth · Active');
    assert.equal(k.subscription.action, null);
    assert.deepEqual(k.first_branch.action, { label: 'Create a branch', to: ROUTES.branchNew });
  });

  test('a running trial shows its days as evidence; an ended subscription asks for a review, not a new trial', () => {
    const trial = byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 0, featuredBranch: null, subscription: { entitled: true, hasAny: true, planName: 'Starter', statusLabel: 'Free trial', trialDaysLeft: 12 } }));
    assert.equal(trial.subscription.evidence, 'Starter · Free trial · 12 days left');
    const one = byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 0, featuredBranch: null, subscription: { entitled: true, hasAny: true, planName: 'Starter', statusLabel: 'Free trial', trialDaysLeft: 1 } }));
    assert.match(one.subscription.evidence, /1 day left/);
    const ended = byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 1, featuredBranch: branch(), subscription: { entitled: false, hasAny: true } }));
    assert.equal(ended.subscription.status, 'incomplete');
    assert.deepEqual(ended.subscription.action, { label: 'Review your plan', to: ROUTES.subscription });
  });

  test('one branch is enough — an institute is never required to have several', () => {
    const k = byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 1, featuredBranch: branch(), subscription: entitled }));
    assert.equal(k.first_branch.status, 'complete');
    assert.equal(k.first_branch.evidence, '1 branch');
    assert.equal(byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 3, featuredBranch: branch(), subscription: entitled })).first_branch.evidence, '3 branches');
  });

  test('branch details need contact AND a city, and say precisely what is missing', () => {
    const judge = (featuredBranch) => byKey(buildSetupChecklist({ institute: bareInstitute, branchCount: 1, featuredBranch, subscription: entitled })).branch_details;
    const id = 'c'.repeat(24);
    assert.equal(judge(branch({ id, phone: '9876543210', address: { city: 'Lucknow' } })).status, 'complete');
    assert.equal(judge(branch({ id, email: 'a@b.test', address: { city: 'Lucknow' } })).status, 'complete');
    const noCity = judge(branch({ id, phone: '9876543210' }));
    assert.equal(noCity.status, 'incomplete');
    assert.match(noCity.description, /a city/);
    assert.deepEqual(noCity.action, { label: 'Complete branch details', to: `/dashboard/branches/${id}/edit` });
    const noContact = judge(branch({ id, address: { city: 'Lucknow' } }));
    assert.match(noContact.description, /phone or email/);
    assert.match(judge(branch({ id })).description, /phone or email and a city/);
    // whitespace is not evidence
    assert.equal(judge(branch({ id, phone: '   ', email: '\t', address: { city: ' ' } })).status, 'incomplete');
  });

  test('institute profile and contact: complete from data, otherwise honestly unavailable (no editing screen yet)', () => {
    const k = byKey(buildSetupChecklist({ institute: fullInstitute, branchCount: 1, featuredBranch: branch(), subscription: entitled }));
    assert.equal(k.institute_profile.status, 'complete');
    assert.equal(k.institute_profile.available, true);
    assert.equal(k.institute_contact.status, 'complete');
    // missing any one profile part keeps it incomplete
    for (const drop of ['line1', 'city', 'state', 'pincode']) {
      const institute = { ...fullInstitute, address: { ...fullInstitute.address, [drop]: '' } };
      assert.equal(byKey(buildSetupChecklist({ institute, branchCount: 1, featuredBranch: branch(), subscription: entitled })).institute_profile.status, 'incomplete', drop);
    }
    assert.equal(byKey(buildSetupChecklist({ institute: { ...fullInstitute, legalName: ' ' }, branchCount: 0, featuredBranch: null, subscription: entitled })).institute_profile.status, 'incomplete');
    // an email alone satisfies contact
    assert.equal(byKey(buildSetupChecklist({ institute: { contact: { email: 'x@y.test' } }, branchCount: 0, featuredBranch: null, subscription: entitled })).institute_contact.status, 'complete');
  });

  test('progress counts complete items plus incomplete items that can actually be done; it can reach 100 %', () => {
    const everything = buildSetupChecklist({ institute: fullInstitute, branchCount: 2, featuredBranch: branch({ phone: '9876543210', address: { city: 'Delhi' } }), subscription: entitled });
    assert.deepEqual(everything.progress, { complete: 5, total: 5, percent: 100 });
    // plan + branch done, branch details missing (actionable), profile / contact missing (not actionable → left out of the denominator)
    const partial = buildSetupChecklist({ institute: bareInstitute, branchCount: 1, featuredBranch: branch(), subscription: entitled });
    assert.deepEqual(partial.progress, { complete: 2, total: 3, percent: 67 });
  });

  test('a complete item is never presented with an action; an unavailable one never has a link', () => {
    for (const subscription of [none, entitled]) {
      for (const institute of [bareInstitute, fullInstitute]) {
        for (const [branchCount, featuredBranch] of [[0, null], [1, branch()], [1, branch({ phone: '1', address: { city: 'x' } })]]) {
          for (const item of buildSetupChecklist({ institute, branchCount, featuredBranch, subscription }).items) {
            if (item.status === 'complete') assert.equal(item.action, null, item.key);
            if (!item.available && item.status === 'incomplete') {
              assert.equal(item.action, null, item.key);
              assert.ok(item.unavailableReason, item.key);
            }
            if (item.status === 'complete') assert.ok(item.evidence, `${item.key} has no evidence`);
          }
        }
      }
    }
  });

  test('deterministic: the same facts always give the same checklist, and the inputs are not modified', () => {
    const facts = { institute: fullInstitute, branchCount: 1, featuredBranch: branch(), subscription: entitled };
    const frozen = JSON.stringify(facts);
    assert.deepEqual(buildSetupChecklist(facts), buildSetupChecklist(facts));
    assert.equal(JSON.stringify(facts), frozen);
  });

  test('missing or malformed inputs degrade to "incomplete", never throw and never invent evidence', () => {
    for (const facts of [
      { institute: null, branchCount: 0, featuredBranch: null, subscription: null },
      { institute: undefined, branchCount: 0, featuredBranch: null, subscription: undefined },
      { institute: { address: null, contact: null, legalName: 5 }, branchCount: 0, featuredBranch: null, subscription: {} },
    ]) {
      const list = buildSetupChecklist(facts);
      assert.equal(list.items.length, 5);
      assert.ok(list.items.every((i) => i.status === 'incomplete'));
      assert.deepEqual(list.progress.complete, 0);
    }
  });
});

describe('activity feed: only what the sources can prove', () => {
  const ev = (id, type, at, extra = {}) => ({ id, type, createdAt: at, by: 'system', fromPlan: null, toPlan: null, ...extra });

  test('every subscription event type has wording (a new type cannot ship unlabelled)', () => {
    assert.deepEqual(Object.keys(SUBSCRIPTION_TITLES).sort(), [...EVENT_TYPES].sort());
    for (const type of EVENT_TYPES) assert.ok(fromSubscriptionEvent(ev('1', type, '2026-01-01T00:00:00Z')).title.length > 3);
    assert.equal(fromSubscriptionEvent(ev('1', 'SOMETHING_NEW', '2026-01-01T00:00:00Z')).title, 'Subscription updated');
  });

  test('items have one fixed shape and a stable prefixed id', () => {
    const item = fromSubscriptionEvent(ev('abc', 'PLAN_CHANGED', '2026-03-01T10:00:00Z', { by: 'platform', fromPlan: { id: '1', name: 'Starter' }, toPlan: { id: '2', name: 'Pro' } }));
    assert.deepEqual(item, { id: 'subscription:abc', source: 'subscription', type: 'PLAN_CHANGED', title: 'Plan changed', detail: 'Starter → Pro', at: '2026-03-01T10:00:00.000Z', by: 'platform' });
    const branch = fromBranchCreation({ _id: 'b1', name: 'Main', createdAt: new Date('2026-02-01T00:00:00Z') });
    assert.deepEqual(branch, { id: 'branch:b1', source: 'branch', type: 'BRANCH_CREATED', title: 'Branch created', detail: 'Main', at: '2026-02-01T00:00:00.000Z', by: null });
  });

  test('merged newest first, with a stable tie-break, from both sources', () => {
    const feed = mergeActivity({
      subscriptionEvents: [ev('1', 'TRIAL_STARTED', '2026-03-01T00:00:00Z'), ev('2', 'PLAN_CHANGED', '2026-03-05T00:00:00Z')],
      branches: [{ _id: 'x', name: 'Main', createdAt: '2026-03-03T00:00:00Z' }],
    });
    assert.deepEqual(feed.map((i) => i.id), ['subscription:2', 'branch:x', 'subscription:1']);
    // identical timestamps: ordered by id, deterministically, whatever the input order
    const t = '2026-04-01T00:00:00Z';
    const a = mergeActivity({ subscriptionEvents: [ev('a', 'TRIAL_STARTED', t), ev('b', 'TRIAL_STARTED', t)], branches: [] });
    const b = mergeActivity({ subscriptionEvents: [ev('b', 'TRIAL_STARTED', t), ev('a', 'TRIAL_STARTED', t)], branches: [] });
    assert.deepEqual(a.map((i) => i.id), b.map((i) => i.id));
  });

  test('limited to ten items however many are supplied, and a smaller limit is honoured', () => {
    const many = Array.from({ length: 30 }, (_, i) => ev(String(i), 'TRIAL_STARTED', new Date(Date.UTC(2026, 0, 1 + i)).toISOString()));
    assert.equal(mergeActivity({ subscriptionEvents: many }).length, MAX_ITEMS);
    assert.equal(mergeActivity({ subscriptionEvents: many, limit: 3 }).length, 3);
    assert.equal(mergeActivity({ subscriptionEvents: many, limit: 500 }).length, MAX_ITEMS);
    for (const bad of [0, -1, 1.5, 'x', null]) assert.equal(mergeActivity({ subscriptionEvents: many, limit: bad }).length, MAX_ITEMS);
  });

  test('an empty history is an empty feed; unusable timestamps are dropped, not invented', () => {
    assert.deepEqual(mergeActivity(), []);
    assert.deepEqual(mergeActivity({ subscriptionEvents: [], branches: [] }), []);
    const feed = mergeActivity({ subscriptionEvents: [ev('1', 'TRIAL_STARTED', 'not a date'), ev('2', 'TRIAL_STARTED', null)], branches: [{ _id: 'z', name: 'Z', createdAt: undefined }] });
    assert.deepEqual(feed, []);
  });

  test('nothing but the documented keys leaves the module (no actor ids, no reasons, no raw documents)', () => {
    const item = fromSubscriptionEvent(ev('1', 'CANCELLATION_REQUESTED', '2026-01-01T00:00:00Z', { by: 'institute', reason: 'SECRET NOTE', actorId: 'u1', subscriptionId: 's1' }));
    assert.deepEqual(Object.keys(item).sort(), ['at', 'by', 'detail', 'id', 'source', 'title', 'type']);
    assert.ok(!JSON.stringify(item).includes('SECRET NOTE'));
    const branch = fromBranchCreation({ _id: 'b', name: 'N', createdAt: '2026-01-01T00:00:00Z', createdBy: 'u9', instituteId: 'i9', phone: '123' });
    assert.deepEqual(Object.keys(branch).sort(), ['at', 'by', 'detail', 'id', 'source', 'title', 'type']);
  });
});
