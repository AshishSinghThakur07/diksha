// Module 07 / Sprint 05 — trial and subscription lifecycle over HTTP, driven by a controllable SERVER clock.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Subscription, Plan, createPlan, ROOMY_ENTITLEMENTS } = require('../helpers/factories');
const { src } = require('../helpers/server');

const clock = src('subscription/clock');
const { reconcileSubscriptions } = src('services/subscription.service');

let http;
let w;
let paid; // 14-day trial, ₹999 / month
let free; // free, open-ended, no trial
let noTrial; // paid, no trial

const BASE = new Date('2026-03-10T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const at = (days = 0) => new Date(BASE.getTime() + days * DAY);
const setNow = (days = 0) => clock.setClock(() => at(days));
const iso = (d) => new Date(d).toISOString();

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
// Fresh world + plans (db.clear() removes plans too, so tests that reset mid-way must use this)
const resetWorld = async () => {
  await db.clear();
  w = await build();
  paid = await createPlan({ code: 'PAID', priceMinor: 99900, billingInterval: 'monthly', trialDays: 14 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 5 });
  free = await createPlan({ code: 'FREE', priceMinor: 0, trialDays: 0 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 3 });
  noTrial = await createPlan({ code: 'NOTRIAL', priceMinor: 50000, billingInterval: 'yearly', trialDays: 0 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 3 });
  setNow(0);
};
beforeEach(resetWorld);
afterEach(() => clock.resetClock());

// ── helpers ───────────────────────────────────────────────────────────────────
const asPlatform = (instituteId = w.A._id) => ({ as: w.superAdmin, headers: { 'X-Institute-Id': String(instituteId) } });
const view = (as, extra) => http.get('/api/subscription', { as, ...extra });
const post = (path, body, o) => http.post(`/api/subscription/${path}`, { body, ...o });
const sub = (res) => res.body.data.subscription;
const stored = async (instituteId = w.A._id) => Subscription.findOne({}).sort({ createdAt: -1 }).byTenant(instituteId).lean();

const startTrial = (as = w.ownerA, plan = paid) => post('trial', { planId: String(plan._id) }, { as });
const assign = (plan = paid, instituteId = w.A._id) => post('assign', { planId: String(plan._id) }, asPlatform(instituteId));
const platformAction = (name, body = {}, instituteId = w.A._id) => post(name, body, asPlatform(instituteId));

describe('authentication and role gates', () => {
  test('every endpoint rejects anonymous callers (401)', async () => {
    const calls = [
      http.get('/api/subscription'), http.get('/api/subscriptions'), http.get('/api/subscriptions/unsubscribed'),
      ...['trial', 'cancel', 'revoke-cancellation', 'assign', 'activate', 'pause', 'past-due', 'renew', 'expire'].map((p) => http.post(`/api/subscription/${p}`, { body: {} })),
    ];
    for (const res of await Promise.all(calls)) assert.equal(res.status, 401);
  });

  test('branch admin, tutor, student and parent have no access to subscription endpoints (403)', async () => {
    for (const user of [w.adminA1, w.adminNoBranch, w.tutorA1, w.studentA1, w.parentA1]) {
      assert.equal((await view(user)).status, 403, user.role);
      assert.equal((await post('trial', { planId: String(paid._id) }, { as: user })).status, 403, user.role);
      assert.equal((await post('cancel', {}, { as: user })).status, 403, user.role);
    }
    assert.equal(await Subscription.countDocuments({}).unscoped(), 0);
  });

  test('institute admins cannot use any platform action — they cannot move themselves onto a paid plan', async () => {
    for (const path of ['assign', 'activate', 'pause', 'past-due', 'renew', 'expire']) {
      const res = await post(path, path === 'assign' ? { planId: String(paid._id) } : {}, { as: w.ownerA });
      assert.equal(res.status, 403, path);
    }
    assert.equal((await http.get('/api/subscriptions', { as: w.ownerA })).status, 403);
    assert.equal((await http.get('/api/subscriptions/unsubscribed', { as: w.ownerA })).status, 403);
    assert.equal(await Subscription.countDocuments({}).unscoped(), 0);
  });
});

describe('an institute with no subscription', () => {
  test('sees an empty state, is trial-eligible and is offered a trial', async () => {
    const res = await view(w.ownerA);
    assert.equal(res.status, 200);
    assert.equal(sub(res), null);
    assert.equal(res.body.data.trialEligible, true);
    assert.equal(res.body.data.hasCurrentSubscription, false);
  });

  test('a platform admin sees the same institute with the assign action', async () => {
    const res = await view(w.superAdmin, { headers: { 'X-Institute-Id': String(w.A._id) } });
    assert.equal(res.status, 200);
    assert.equal(sub(res), null);
  });
});

describe('free trial', () => {
  test('an institute admin starts a trial: window computed from the SERVER clock', async () => {
    const res = await startTrial();
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const s = sub(res);
    assert.equal(s.status, 'trialing');
    assert.equal(iso(s.trialStart), iso(at(0)));
    assert.equal(iso(s.trialEnd), iso(at(14)));
    assert.equal(s.state.isTrialActive, true);
    assert.equal(s.state.isEntitled, true);
    assert.equal(s.state.trialDaysLeft, 14);
    assert.equal(s.plan.code, 'PAID');
    assert.equal(res.body.data.trialEligible, false);
    assert.ok(s.actions.includes('cancel'));
    assert.ok(!s.actions.includes('activate')); // platform-only
    const row = await stored();
    assert.equal(String(row.createdBy), String(w.ownerA._id));
    assert.equal(String(row.instituteId), String(w.A._id));
  });

  test('the browser cannot influence the dates (Date / If-Modified-Since headers are ignored)', async () => {
    const res = await post('trial', { planId: String(paid._id) }, { as: w.ownerA, headers: { Date: 'Mon, 01 Jan 2040 00:00:00 GMT' } });
    assert.equal(iso(sub(res).trialStart), iso(at(0)));
  });

  test('the days left count down; the trial ends exactly at trialEnd', async () => {
    await startTrial();
    setNow(13.5);
    assert.equal(sub(await view(w.ownerA)).state.trialDaysLeft, 1);
    setNow(14);
    const ended = sub(await view(w.ownerA));
    assert.equal(ended.status, 'expired');
    assert.equal(ended.state.isEntitled, false);
    assert.equal(ended.state.denial.code, 'TRIAL_EXPIRED');
  });

  test('only once per institute — ever', async () => {
    await startTrial();
    const again = await startTrial();
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'TRIAL_NOT_AVAILABLE');
    // …even after the first one is over
    await post('cancel', {}, { as: w.ownerA });
    const afterCancel = await startTrial();
    assert.equal(afterCancel.status, 409);
    assert.equal(afterCancel.body.code, 'TRIAL_NOT_AVAILABLE');
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 1);
  });

  test('another institute is not affected', async () => {
    await startTrial(w.ownerA);
    assert.equal((await startTrial(w.ownerB)).status, 201);
  });

  test('plan rules: no trial on a plan without one; hidden plans do not exist for institutes', async () => {
    const t = await startTrial(w.ownerA, free);
    assert.equal(t.status, 409);
    assert.equal(t.body.code, 'PLAN_NOT_TRIALABLE');
    const draft = await createPlan({ code: 'DRAFT', status: 'inactive', trialDays: 7 });
    const archived = await createPlan({ code: 'OLD', status: 'archived', trialDays: 7 });
    for (const plan of [draft, archived]) assert.equal((await startTrial(w.ownerA, plan)).status, 404);
    assert.equal((await post('trial', { planId: '64b64b64b64b64b64b64b64b' }, { as: w.ownerA })).status, 404);
    assert.equal((await post('trial', { planId: 'nope' }, { as: w.ownerA })).status, 400);
    assert.equal(await Subscription.countDocuments({}).unscoped(), 0);
  });

  test('the body names a plan and nothing else', async () => {
    for (const extra of [{ status: 'active' }, { trialDays: 365 }, { instituteId: String(w.B._id) }, { trialEnd: '2099-01-01' }, { price: 0 }, { entitlements: {} }]) {
      const res = await post('trial', { planId: String(paid._id), ...extra }, { as: w.ownerA });
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
    assert.equal((await post('trial', {}, { as: w.ownerA })).status, 400);
    assert.equal(await Subscription.countDocuments({}).unscoped(), 0);
  });

  test('simultaneous starts: exactly one wins', async () => {
    const results = await Promise.all(Array.from({ length: 6 }, () => startTrial()));
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409, 409, 409, 409, 409]);
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 1);
  });
});

describe('time passing (server clock): lapses are computed on read and persisted by reconcile', () => {
  test('an unreconciled lapsed trial is already denied; reads never write', async () => {
    await startTrial();
    setNow(20);
    const before = await stored();
    const asOwner = sub(await view(w.ownerA));
    assert.equal(asOwner.status, 'expired');
    assert.equal(asOwner.state.isEntitled, false);
    const asPlatform = sub(await view(w.superAdmin, { headers: { 'X-Institute-Id': String(w.A._id) } }));
    assert.equal(asPlatform.storedStatus, 'trialing');
    assert.equal(asPlatform.lapsePending, true);
    const after = await stored();
    assert.equal(after.status, 'trialing'); // the GETs did not write
    assert.equal(String(after.updatedAt), String(before.updatedAt));
  });

  test('reconcile persists the lapse, is idempotent, and only touches what changed', async () => {
    await startTrial(w.ownerA);
    await startTrial(w.ownerB);
    setNow(20);
    const first = await reconcileSubscriptions();
    assert.equal(first.changed, 2);
    for (const inst of [w.A, w.B]) {
      const row = await stored(inst._id);
      assert.equal(row.status, 'expired');
      assert.equal(iso(row.endedAt), iso(at(14)));
      assert.equal(row.updatedBy, null); // the system
    }
    assert.equal((await reconcileSubscriptions()).changed, 0);
  });

  test('reconcile leaves subscriptions that are still valid alone', async () => {
    await startTrial();
    setNow(5);
    assert.equal((await reconcileSubscriptions()).changed, 0);
    assert.equal((await stored()).status, 'trialing');
  });

  test('a write action first settles the lapse: cancelling an already-lapsed trial finds no current subscription', async () => {
    await startTrial();
    setNow(30);
    const res = await post('cancel', {}, { as: w.ownerA });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'NO_SUBSCRIPTION');
    assert.equal((await stored()).status, 'expired'); // settled as expired, not as cancelled
  });

  test('after a trial lapses the platform can assign a subscription', async () => {
    await startTrial();
    setNow(30);
    const res = await assign(paid);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(sub(res).status, 'active');
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 2); // history kept
  });

  test('active → past_due at the period end (still entitled) → expired when the grace is over', async () => {
    await assign(paid); // monthly from day 0 → ends 2026-04-10
    const end = new Date(sub(await view(w.ownerA)).currentPeriodEnd);
    clock.setClock(() => new Date(end.getTime() + 2 * DAY));
    const grace = sub(await view(w.ownerA));
    assert.equal(grace.status, 'past_due');
    assert.equal(grace.state.isEntitled, true);
    assert.equal(iso(grace.state.graceEndsAt), iso(new Date(end.getTime() + 7 * DAY)));
    clock.setClock(() => new Date(end.getTime() + 8 * DAY));
    const over = sub(await view(w.ownerA));
    assert.equal(over.status, 'expired');
    assert.equal(over.state.isEntitled, false);
    assert.equal(over.state.denial.code, 'SUBSCRIPTION_INACTIVE');
    await reconcileSubscriptions();
    const row = await stored();
    assert.equal(row.status, 'expired');
    assert.equal(iso(row.pastDueSince), iso(end)); // the chain active → past_due → expired was persisted in order
  });

  test('the configured grace period is honoured', async () => {
    const original = process.env.SUBSCRIPTION_GRACE_DAYS;
    try {
      process.env.SUBSCRIPTION_GRACE_DAYS = '0';
      await assign(paid);
      const end = new Date(sub(await view(w.ownerA)).currentPeriodEnd);
      clock.setClock(() => new Date(end.getTime() + 1000));
      assert.equal(sub(await view(w.ownerA)).status, 'expired');
    } finally {
      if (original === undefined) delete process.env.SUBSCRIPTION_GRACE_DAYS;
      else process.env.SUBSCRIPTION_GRACE_DAYS = original;
    }
  });
});

describe('platform: assign / activate', () => {
  test('assign creates an ACTIVE subscription with a billing period from the server clock', async () => {
    const res = await assign(paid);
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const s = sub(res);
    assert.equal(s.status, 'active');
    assert.equal(iso(s.currentPeriodStart), iso(at(0)));
    assert.equal(iso(s.currentPeriodEnd), '2026-04-10T10:00:00.000Z'); // one calendar month
    assert.equal(s.trialStart, null);
    assert.ok(s.actions.includes('pause') && s.actions.includes('renew') && s.actions.includes('change-plan'));
  });

  test('yearly plans get a yearly period; free plans are open-ended', async () => {
    assert.equal(iso(sub(await assign(noTrial)).currentPeriodEnd), '2027-03-10T10:00:00.000Z');
    await resetWorld();
    const f = sub(await assign(free));
    assert.equal(f.currentPeriodEnd, null);
    assert.equal(f.status, 'active');
  });

  test('only one current subscription: a second assign is refused', async () => {
    await assign(paid);
    const res = await assign(noTrial);
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'SUBSCRIPTION_EXISTS');
  });

  test('only plans on offer can be assigned', async () => {
    for (const status of ['inactive', 'archived']) {
      const plan = await createPlan({ code: `X_${status}`, status });
      const res = await assign(plan);
      assert.equal(res.status, 409, status);
      assert.equal(res.body.code, 'PLAN_NOT_AVAILABLE');
    }
    assert.equal((await post('assign', { planId: '64b64b64b64b64b64b64b64b' }, asPlatform())).status, 404);
  });

  test('without X-Institute-Id a platform admin acts on its HOME institute, never on another', async () => {
    const res = await post('assign', { planId: String(paid._id) }, { as: w.superAdmin });
    assert.equal(res.status, 201);
    assert.equal(await Subscription.countDocuments({}).byTenant(w.P._id), 1);
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 0);
  });

  test('activate converts a trial: the paid period starts now; optionally on another plan', async () => {
    await startTrial();
    setNow(5);
    const res = await platformAction('activate', { planId: String(noTrial._id) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const s = sub(res);
    assert.equal(s.status, 'active');
    assert.equal(s.plan.code, 'NOTRIAL');
    assert.equal(iso(s.currentPeriodStart), iso(at(5)));
    assert.equal(iso(s.currentPeriodEnd), '2027-03-15T10:00:00.000Z');
    assert.equal(iso(s.trialEnd), iso(at(14))); // the trial window is kept as history
  });

  test('activate on a running subscription is refused; plan switching has its own action', async () => {
    await assign(paid);
    assert.equal((await platformAction('activate')).body.code, 'INVALID_TRANSITION');
    await resetWorld();
    await startTrial(w.ownerA, paid);
    await platformAction('activate'); // trial → active
    await platformAction('pause'); // active → paused
    // resuming a paused subscription must not smuggle in a different plan
    const res = await platformAction('activate', { planId: String(noTrial._id) });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'USE_CHANGE_PLAN');
  });

  test('activate with no current subscription → 409 NO_SUBSCRIPTION', async () => {
    const res = await platformAction('activate');
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'NO_SUBSCRIPTION');
  });
});

describe('platform: pause / past-due / renew / expire', () => {
  test('pause stops access; activate resumes it while the period is still running', async () => {
    await assign(paid);
    const paused = sub(await platformAction('pause'));
    assert.equal(paused.status, 'paused');
    assert.equal(paused.state.isEntitled, false);
    assert.equal(paused.state.denial.code, 'SUBSCRIPTION_PAUSED');
    setNow(10);
    assert.equal(sub(await view(w.ownerA)).status, 'paused'); // time alone never ends a pause
    const resumed = sub(await platformAction('activate'));
    assert.equal(resumed.status, 'active');
    assert.equal(resumed.state.isEntitled, true);
  });

  test('resuming after the period has ended needs a renewal', async () => {
    await assign(paid);
    await platformAction('pause');
    setNow(40);
    const res = await platformAction('activate');
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'PERIOD_ENDED');
    const renewed = await platformAction('renew');
    assert.equal(renewed.status, 200, JSON.stringify(renewed.body));
    assert.equal(sub(renewed).status, 'active');
    assert.equal(iso(sub(renewed).currentPeriodStart), iso(at(40))); // late renewal restarts from now
  });

  test('past-due keeps access for the grace window, counted from now', async () => {
    await assign(paid);
    const res = await platformAction('past-due');
    const s = sub(res);
    assert.equal(s.status, 'past_due');
    assert.equal(s.state.isEntitled, true);
    assert.equal(iso(s.state.graceEndsAt), iso(at(7)));
    setNow(8);
    assert.equal(sub(await view(w.ownerA)).status, 'expired');
  });

  test('pause and past-due only apply to an active subscription', async () => {
    await startTrial();
    for (const action of ['pause', 'past-due']) {
      const res = await platformAction(action);
      assert.equal(res.status, 409, action);
      assert.equal(res.body.code, 'INVALID_TRANSITION');
    }
  });

  test('renew: an early renewal EXTENDS from the current end', async () => {
    await assign(paid); // 03-10 → 04-10
    setNow(10);
    const s = sub(await platformAction('renew'));
    assert.equal(iso(s.currentPeriodStart), '2026-04-10T10:00:00.000Z');
    assert.equal(iso(s.currentPeriodEnd), '2026-05-10T10:00:00.000Z');
    assert.equal(s.status, 'active');
  });

  test('renew recovers a past-due subscription', async () => {
    await assign(paid);
    await platformAction('past-due');
    const s = sub(await platformAction('renew'));
    assert.equal(s.status, 'active');
    assert.equal(s.state.graceEndsAt, null);
    assert.equal((await stored()).pastDueSince, null);
  });

  test('renew refusals: nothing to renew on a free plan, not on a trial, not while a cancellation is scheduled', async () => {
    await assign(free);
    assert.equal((await platformAction('renew')).body.code, 'NOTHING_TO_RENEW');
    await resetWorld();
    await startTrial();
    assert.equal((await platformAction('renew')).body.code, 'INVALID_TRANSITION');
    await platformAction('expire');
    await assign(paid);
    await post('cancel', {}, { as: w.ownerA });
    assert.equal((await platformAction('renew')).body.code, 'CANCELLATION_SCHEDULED');
  });

  test('expire ends the subscription; nothing can be done to an ended one', async () => {
    await assign(paid);
    const s = sub(await platformAction('expire'));
    assert.equal(s.status, 'expired');
    assert.equal(s.isCurrent, false);
    assert.ok(iso((await stored()).endedAt));
    for (const action of ['pause', 'past-due', 'renew', 'expire', 'activate']) {
      const res = await platformAction(action);
      assert.equal(res.status, 409, action);
      assert.equal(res.body.code, 'NO_SUBSCRIPTION', action);
    }
    assert.equal((await assign(paid)).status, 201); // a new subscription may follow; history stays
  });

  test('platform action bodies accept only an optional reason', async () => {
    await assign(paid);
    for (const name of ['pause', 'past-due', 'renew', 'expire']) {
      for (const extra of [{ status: 'active' }, { planId: String(free._id) }, { currentPeriodEnd: '2099-01-01' }, { instituteId: String(w.B._id) }]) {
        assert.equal((await platformAction(name, extra)).status, 400, `${name} ${JSON.stringify(extra)}`);
      }
      assert.equal((await platformAction(name, { reason: 'x'.repeat(501) })).status, 400);
    }
    assert.equal((await stored()).status, 'active');
  });
});

describe('cancellation', () => {
  test('a trial is cancelled immediately', async () => {
    await startTrial();
    const s = sub(await post('cancel', {}, { as: w.ownerA }));
    assert.equal(s.status, 'cancelled');
    assert.equal(s.state.isEntitled, false);
    assert.equal(s.isCurrent, false);
    const row = await stored();
    assert.equal(iso(row.cancelledAt), iso(at(0)));
    assert.equal(iso(row.endedAt), iso(at(0)));
  });

  test('a paid subscription is cancelled AT PERIOD END: access continues, then it ends', async () => {
    await assign(paid);
    const res = await post('cancel', {}, { as: w.ownerA });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const s = sub(res);
    assert.equal(s.status, 'active');
    assert.equal(s.cancelAtPeriodEnd, true);
    assert.equal(s.state.isEntitled, true);
    assert.equal(s.state.cancelsAtPeriodEnd, true);
    assert.ok(s.actions.includes('revoke-cancellation') && !s.actions.includes('cancel'));

    setNow(20);
    assert.equal(sub(await view(w.ownerA)).status, 'active'); // still inside the period
    setNow(31);
    const ended = sub(await view(w.ownerA));
    assert.equal(ended.status, 'cancelled'); // period ended: no grace for a cancellation
    assert.equal(ended.state.isEntitled, false);
    await reconcileSubscriptions();
    const row = await stored();
    assert.equal(row.status, 'cancelled');
    assert.equal(iso(row.endedAt), '2026-04-10T10:00:00.000Z');
    assert.ok(row.cancelledAt && iso(row.cancelledAt) === iso(at(0)));
  });

  test('revoking restores the subscription', async () => {
    await assign(paid);
    await post('cancel', {}, { as: w.ownerA });
    const s = sub(await post('revoke-cancellation', {}, { as: w.ownerA }));
    assert.equal(s.cancelAtPeriodEnd, false);
    assert.equal(s.cancelledAt, null);
    setNow(31);
    assert.equal(sub(await view(w.ownerA)).status, 'past_due'); // an ordinary lapse now, no cancellation
  });

  test('guard rails: twice → 409; revoke with nothing scheduled → 409; a lapsed cancellation cannot be revoked', async () => {
    await assign(paid);
    assert.equal((await post('revoke-cancellation', {}, { as: w.ownerA })).body.code, 'NO_CANCELLATION');
    await post('cancel', {}, { as: w.ownerA });
    assert.equal((await post('cancel', {}, { as: w.ownerA })).body.code, 'ALREADY_CANCELLING');
    setNow(31);
    const res = await post('revoke-cancellation', {}, { as: w.ownerA });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'NO_SUBSCRIPTION');
  });

  test('free (open-ended) and paused subscriptions have no period to wait for: cancelled immediately', async () => {
    await assign(free);
    assert.equal(sub(await post('cancel', {}, { as: w.ownerA })).status, 'cancelled');
    await resetWorld();
    await assign(paid);
    await platformAction('pause');
    assert.equal(sub(await post('cancel', {}, { as: w.ownerA })).status, 'cancelled');
  });

  test('only the platform may end a running billing period immediately', async () => {
    await assign(paid);
    const refused = await post('cancel', { immediately: true }, { as: w.ownerA });
    assert.equal(refused.status, 403);
    assert.equal((await stored()).status, 'active');
    const done = sub(await post('cancel', { immediately: true }, asPlatform()));
    assert.equal(done.status, 'cancelled');
  });

  test('cancel bodies accept only { immediately?, reason? }', async () => {
    await assign(paid);
    for (const extra of [{ status: 'active' }, { cancelAtPeriodEnd: false }, { endedAt: '2099-01-01' }, { immediately: 'yes' }]) {
      assert.equal((await post('cancel', extra, { as: w.ownerA })).status, 400, JSON.stringify(extra));
    }
    assert.equal((await post('revoke-cancellation', { reason: 'x' }, { as: w.ownerA })).status, 400);
    assert.equal(sub(await view(w.ownerA)).cancelAtPeriodEnd, false);
  });

  test('cancelling does not delete anything', async () => {
    await assign(paid);
    await post('cancel', { immediately: true }, asPlatform());
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 1);
  });
});

describe('concurrency', () => {
  test('racing state changes cannot both win', async () => {
    await assign(paid);
    const results = await Promise.all([platformAction('pause'), platformAction('pause'), platformAction('expire')]);
    assert.ok(results.some((r) => r.status === 200));
    const row = await stored();
    assert.ok(['paused', 'expired'].includes(row.status));
    assert.equal(await Subscription.countDocuments({ status: { $in: ['active', 'trialing', 'past_due', 'paused'] } }).byTenant(w.A._id) <= 1, true);
  });

  test('two scheduled-cancellation requests: one wins, the other is told it is already scheduled', async () => {
    await assign(paid);
    const results = await Promise.all([post('cancel', {}, { as: w.ownerA }), post('cancel', {}, { as: w.ownerA })]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  });
});

describe('platform overview', () => {
  test('lists every institute’s subscription with filters and pagination', async () => {
    await assign(paid, w.A._id);
    await assign(free, w.B._id);
    const all = await http.get('/api/subscriptions', { as: w.superAdmin });
    assert.equal(all.status, 200, JSON.stringify(all.body));
    assert.equal(all.body.data.subscriptions.length, 2);
    assert.deepEqual(all.body.data.pagination, { total: 2, page: 1, limit: 20, pages: 1 });
    const row = all.body.data.subscriptions.find((s) => s.institute.name === 'Institute A');
    assert.equal(row.plan.code, 'PAID');
    assert.equal(row.status, 'active');

    assert.equal((await http.get(`/api/subscriptions?planId=${free._id}`, { as: w.superAdmin })).body.data.subscriptions.length, 1);
    assert.equal((await http.get('/api/subscriptions?status=trialing', { as: w.superAdmin })).body.data.subscriptions.length, 0);
    assert.equal((await http.get('/api/subscriptions?search=institute b', { as: w.superAdmin })).body.data.subscriptions[0].institute.name, 'Institute B');
    assert.equal((await http.get('/api/subscriptions?search=.*', { as: w.superAdmin })).body.data.subscriptions.length, 0);
    assert.equal((await http.get('/api/subscriptions?limit=1&page=2', { as: w.superAdmin })).body.data.subscriptions.length, 1);
    for (const q of ['status=weird', 'page=0', 'limit=500', 'planId=nope', 'status[$ne]=active']) {
      assert.equal((await http.get(`/api/subscriptions?${q}`, { as: w.superAdmin })).status, 400, q);
    }
  });

  test('the platform view names the institute being managed; an institute admin view does not carry it', async () => {
    const platformView = await http.get('/api/subscription', asPlatform(w.B._id));
    assert.deepEqual(platformView.body.data.institute, { id: String(w.B._id), name: 'Institute B', slug: 'institute-b' });
    const own = await view(w.ownerA);
    assert.equal(own.body.data.institute, undefined);
  });

  test('institutes without a current subscription can be listed so one can be assigned', async () => {
    const names = async (q = '') => (await http.get(`/api/subscriptions/unsubscribed${q}`, { as: w.superAdmin })).body.data.institutes.map((i) => i.name).sort();
    assert.deepEqual(await names(), ['Institute A', 'Institute B', 'Platform']);

    await assign(paid, w.A._id);
    assert.deepEqual(await names(), ['Institute B', 'Platform']);

    // an institute whose subscription ended is back on the list, flagged as a returning customer
    await platformAction('expire', {}, w.A._id);
    const res = await http.get('/api/subscriptions/unsubscribed', { as: w.superAdmin });
    const a = res.body.data.institutes.find((i) => i.name === 'Institute A');
    assert.deepEqual({ hadSubscription: a.hadSubscription, keys: Object.keys(a).sort() }, { hadSubscription: true, keys: ['hadSubscription', 'id', 'name', 'slug', 'status'] });
    assert.equal(res.body.data.institutes.find((i) => i.name === 'Institute B').hadSubscription, false);

    assert.deepEqual(await names('?search=institute%20b'), ['Institute B']);
    assert.deepEqual(await names('?search=.*'), []);
    assert.equal((await http.get('/api/subscriptions/unsubscribed?limit=1&page=2', { as: w.superAdmin })).body.data.institutes.length, 1);
    for (const q of ['page=0', 'limit=500', 'search[$ne]=x']) {
      assert.equal((await http.get(`/api/subscriptions/unsubscribed?${q}`, { as: w.superAdmin })).status, 400, q);
    }
  });

  test('shows effective status and flags a pending lapse', async () => {
    await startTrial();
    setNow(30);
    const row = (await http.get('/api/subscriptions', { as: w.superAdmin })).body.data.subscriptions[0];
    assert.equal(row.status, 'expired');
    assert.equal(row.storedStatus, 'trialing');
    assert.equal(row.lapsePending, true);
  });
});
