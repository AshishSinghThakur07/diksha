// Module 07 / Sprint 07 — GET /api/subscription/entitlements: what the plan allows and how much is used.
// Visible to every role of the institute, free of billing data, and strictly the caller's own institute.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Subscription, Plan, createPlan, createStudent, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const clock = src('subscription/clock');
const { addDays } = src('subscription/time');

let http;
let w;
const NOW = new Date('2026-05-01T09:00:00.000Z');
const URL = '/api/subscription/entitlements';

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
});
afterEach(() => clock.resetClock());

const get = (as = w.ownerA, headers) => http.get(URL, { as, headers });
const byKey = (res) => Object.fromEntries(res.body.data.entitlements.map((e) => [e.key, e]));
const plan = (overrides, entitlements) => createPlan({ name: 'Growth', code: 'GROWTH', ...overrides }, entitlements);

describe('who can see it', () => {
  test('anonymous callers are refused', async () => {
    assert.equal((await get(null)).status, 401);
  });

  test('every role of the institute can read it (the UI needs it to hide features)', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5 }));
    for (const user of [w.ownerA, w.adminA1, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      const res = await get(user);
      assert.equal(res.status, 200, user.role);
      assert.equal(res.body.data.active, true);
    }
  });

  test('it tells each caller which plan / subscription actions their role has (UI hints only)', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5 }));
    const permissions = async (user, headers) => (await get(user, headers)).body.data.permissions.sort();
    assert.deepEqual(await permissions(w.ownerA), ['entitlement.read', 'plan.read', 'subscription.cancel', 'subscription.read', 'subscription.request_change', 'subscription.start_trial']);
    for (const user of [w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) assert.deepEqual(await permissions(user), ['entitlement.read'], user.role);
    const platform = await permissions(w.superAdmin, { 'X-Institute-Id': String(w.A._id) });
    assert.ok(platform.includes('plan.manage') && platform.includes('subscription.manage'));
    assert.ok(!(await permissions(w.ownerA)).includes('subscription.manage'));
  });

  test('a platform admin reads the entitlements of the institute they target', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5 }));
    const res = await get(w.superAdmin, { 'X-Institute-Id': String(w.A._id) });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.plan.code, 'GROWTH');
  });

  test('the X-Institute-Id header means nothing to anyone else', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5 }));
    const res = await get(w.ownerB, { 'X-Institute-Id': String(w.A._id) });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.active, false); // B's own (empty) state — A's plan is not visible
    assert.equal(res.body.data.plan, null);
  });
});

describe('what it says', () => {
  test('plan, status, every catalog entitlement with usage for the metered ones', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5, 'students.max': null, 'tutors.max': 1, 'admins.max': 10, 'ai_assistant.enabled': true }));
    const res = await get();
    const d = res.body.data;
    assert.deepEqual(d.plan, { code: 'GROWTH', name: 'Growth' });
    assert.equal(d.status, 'active');
    assert.equal(d.denial, null);
    assert.deepEqual(d.trial, { active: false, daysLeft: null, endsAt: null });

    const e = byKey(res);
    assert.deepEqual(Object.keys(e).sort(), ['admins.max', 'advanced_reports.enabled', 'ai_assistant.enabled', 'branches.max', 'online_classes.enabled', 'storage.max', 'students.max', 'tutors.max']);
    assert.deepEqual({ limit: e['branches.max'].limit, used: e['branches.max'].used, remaining: e['branches.max'].remaining, atLimit: e['branches.max'].atLimit }, { limit: 5, used: 3, remaining: 2, atLimit: false });
    assert.deepEqual({ limit: e['students.max'].limit, unlimited: e['students.max'].unlimited, remaining: e['students.max'].remaining }, { limit: null, unlimited: true, remaining: null });
    assert.deepEqual({ used: e['tutors.max'].used, atLimit: e['tutors.max'].atLimit }, { used: 1, atLimit: true });
    assert.equal(e['ai_assistant.enabled'].enabled, true);
    assert.equal(e['online_classes.enabled'].enabled, false); // not in the plan → off
    assert.equal(e['storage.max'].used, null); // not metered yet — reported as unknown, not 0
    assert.equal(e['storage.max'].limit, 0);
  });

  test('usage is the institute\'s own, counted now', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 10 }));
    assert.equal(byKey(await get())['branches.max'].used, 3);
    // Students are counted as RECORDS (Module 09): the world's student login account is not a student record, so nothing is used yet …
    assert.equal(byKey(await get(w.ownerA))['students.max'].used, 0);
    await createStudent(w.A._id, w.a1._id);
    assert.equal(byKey(await get(w.ownerA))['students.max'].used, 1);
    await provisionSubscription(w.B._id, await plan({ code: 'OTHER' }, { 'branches.max': 10 }));
    assert.equal(byKey(await get(w.ownerB))['branches.max'].used, 2);
  });

  test('a running trial reports its days left', async () => {
    await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 5 }), { status: 'trialing', trialStart: addDays(NOW, -4), trialEnd: addDays(NOW, 10), currentPeriodStart: null, currentPeriodEnd: null });
    const d = (await get()).body.data;
    assert.equal(d.status, 'trialing');
    assert.equal(d.trial.active, true);
    assert.equal(d.trial.daysLeft, 10);
    assert.equal(new Date(d.trial.endsAt).toISOString(), addDays(NOW, 10).toISOString());
  });

  test('no subscription: inactive, with the reason, and every feature off', async () => {
    const res = await get();
    const d = res.body.data;
    assert.equal(d.active, false);
    assert.equal(d.status, null);
    assert.equal(d.denial.code, 'SUBSCRIPTION_REQUIRED');
    for (const e of d.entitlements) {
      if (e.type === 'boolean') assert.equal(e.enabled, false, e.key);
      else assert.equal(e.limit, 0, e.key);
    }
  });

  for (const [label, sub, denial] of [
    ['paused', { status: 'paused', pausedAt: NOW }, 'SUBSCRIPTION_PAUSED'],
    ['cancelled', { status: 'cancelled', endedAt: addDays(NOW, -1) }, 'SUBSCRIPTION_INACTIVE'],
    ['a trial that has ended', { status: 'trialing', trialStart: addDays(NOW, -20), trialEnd: addDays(NOW, -2), currentPeriodStart: null, currentPeriodEnd: null }, 'TRIAL_EXPIRED'],
  ]) {
    test(`${label}: nothing is granted even though the plan lists entitlements`, async () => {
      await provisionSubscription(w.A._id, await plan({}, { 'branches.max': 50, 'ai_assistant.enabled': true }), sub);
      const d = (await get()).body.data;
      assert.equal(d.active, false);
      assert.equal(d.denial.code, denial);
      assert.equal(d.entitlements.find((e) => e.key === 'ai_assistant.enabled').enabled, true, 'the plan itself is still described');
    });
  }
});

describe('what it never says', () => {
  test('no prices, currency, billing period, ids or counts of other tenants', async () => {
    const sub = await provisionSubscription(w.A._id, await plan({ priceMinor: 123456 }, { 'branches.max': 5 }));
    await provisionSubscription(w.B._id, await plan({ code: 'OTHER', name: 'Secret B plan' }, { 'branches.max': 9 }));
    for (const user of [w.ownerA, w.tutorA1, w.studentA1, w.parentA1]) {
      const text = (await get(user)).text;
      for (const leak of ['123456', 'priceMinor', 'currency', 'INR', 'currentPeriod', 'billingInterval', String(sub._id), String(sub.planId), String(w.A._id), String(w.B._id), 'Secret B plan', 'cancelAtPeriodEnd']) {
        assert.ok(!text.includes(leak), `${user.role} saw ${leak}`);
      }
    }
  });

  test('only GET exists: the view cannot be written to', async () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      const res = await http[method](URL, { as: w.superAdmin, body: {}, headers: { 'X-Institute-Id': String(w.A._id) } });
      assert.ok([404, 405].includes(res.status), `${method} → ${res.status}`);
    }
  });
});
