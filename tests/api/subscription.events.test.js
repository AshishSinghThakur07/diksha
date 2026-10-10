// Module 07 / Sprint 06 — subscription history (append-only audit) and plan changes.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Subscription, Plan, createPlan, ROOMY_ENTITLEMENTS } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { AppendOnlyError } = src('utils/schema/appendOnly');
const { TenantScopeError } = src('utils/schema/tenantScope');
const { recordEvent } = src('subscription/events');
const clock = src('subscription/clock');
const { reconcileSubscriptions } = src('services/subscription.service');

let http;
let w;
let paid;
let free;
let pro;

const BASE = new Date('2026-03-10T10:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const setNow = (days = 0) => clock.setClock(() => new Date(BASE.getTime() + days * DAY));

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan, SubscriptionEvent);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
const resetWorld = async () => {
  await db.clear();
  w = await build();
  paid = await createPlan({ code: 'PAID', priceMinor: 99900, trialDays: 14 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 5 });
  free = await createPlan({ code: 'FREE', priceMinor: 0 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 3 });
  pro = await createPlan({ code: 'PRO', priceMinor: 299900 }, { ...ROOMY_ENTITLEMENTS, 'branches.max': 20, 'ai_assistant.enabled': true });
  setNow(0);
};
beforeEach(resetWorld);
afterEach(() => clock.resetClock());

const asPlatform = (instituteId = w.A._id) => ({ as: w.superAdmin, headers: { 'X-Institute-Id': String(instituteId) } });
const post = (path, body, o) => http.post(`/api/subscription/${path}`, { body, ...o });
const events = async (o = { as: w.ownerA }, q = '') => (await http.get(`/api/subscription/events${q}`, o)).body.data.events;
const rawEvents = (instituteId = w.A._id) => SubscriptionEvent.find({}).byTenant(instituteId).sort({ createdAt: 1, _id: 1 }).lean();
const types = async (instituteId) => (await rawEvents(instituteId)).map((e) => e.type);

describe('every lifecycle action records exactly one event', () => {
  test('trial → activate → pause → unpause → past due → renew → cancel scheduled → revoked → cancelled', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    setNow(1);
    await post('activate', {}, asPlatform());
    setNow(2);
    await post('pause', { reason: 'Payment dispute' }, asPlatform());
    setNow(3);
    await post('activate', {}, asPlatform());
    setNow(4);
    await post('past-due', {}, asPlatform());
    setNow(5);
    await post('renew', {}, asPlatform());
    setNow(6);
    await post('cancel', { reason: 'Closing down' }, { as: w.ownerA });
    setNow(7);
    await post('revoke-cancellation', {}, { as: w.ownerA });
    setNow(8);
    await post('cancel', { immediately: true, reason: 'Contract ended' }, asPlatform());

    assert.deepEqual(await types(), [
      'TRIAL_STARTED', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_PAST_DUE',
      'SUBSCRIPTION_RENEWED', 'CANCELLATION_REQUESTED', 'CANCELLATION_REVOKED', 'SUBSCRIPTION_CANCELLED',
    ]);
  });

  test('events carry who, what, when, from, to and why', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    setNow(2);
    await post('activate', { reason: 'Invoice 42 paid offline' }, asPlatform());
    const [trial, activated] = await rawEvents();

    assert.equal(trial.type, 'TRIAL_STARTED');
    assert.equal(trial.fromStatus, null);
    assert.equal(trial.toStatus, 'trialing');
    assert.equal(String(trial.toPlanId), String(paid._id));
    assert.equal(trial.actorType, 'user');
    assert.equal(String(trial.actorId), String(w.ownerA._id));
    assert.equal(trial.actorRole, 'INSTITUTE_ADMIN');
    assert.equal(new Date(trial.createdAt).toISOString(), BASE.toISOString()); // dated by the SERVER clock

    assert.equal(activated.fromStatus, 'trialing');
    assert.equal(activated.toStatus, 'active');
    assert.equal(String(activated.actorId), String(w.superAdmin._id));
    assert.equal(activated.actorRole, 'SUPER_ADMIN');
    assert.equal(activated.reason, 'Invoice 42 paid offline');
    assert.equal(new Date(activated.createdAt).toISOString(), new Date(BASE.getTime() + 2 * DAY).toISOString());
  });

  test('an assignment is an activation from nothing', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const [e] = await rawEvents();
    assert.equal(e.type, 'SUBSCRIPTION_ACTIVATED');
    assert.equal(e.fromStatus, null);
    assert.equal(e.toStatus, 'active');
  });

  test('failed or refused actions leave no event', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const before = await SubscriptionEvent.countDocuments({}).byTenant(w.A._id);
    for (const [path, body, o] of [
      ['activate', {}, asPlatform()], // already active
      ['renew', { status: 'x' }, asPlatform()], // invalid body
      ['pause', {}, { as: w.ownerA }], // 403
      ['trial', { planId: String(paid._id) }, { as: w.ownerA }], // trial not available
      ['cancel', { immediately: true }, { as: w.ownerA }], // 403
    ]) await post(path, body, o);
    assert.equal(await SubscriptionEvent.countDocuments({}).byTenant(w.A._id), before);
  });

  test('time-driven lapses are recorded as SYSTEM events, in order, with a human reason', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform()); // monthly: ends 04-10
    setNow(45); // far past the 7-day grace
    await reconcileSubscriptions();
    const all = await rawEvents();
    assert.deepEqual(all.map((e) => e.type), ['SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_PAST_DUE', 'SUBSCRIPTION_EXPIRED']);
    const [, pastDue, expired] = all;
    assert.equal(pastDue.actorType, 'system');
    assert.equal(pastDue.actorId, null);
    assert.equal(pastDue.fromStatus, 'active');
    assert.equal(pastDue.toStatus, 'past_due');
    assert.equal(expired.fromStatus, 'past_due');
    assert.equal(expired.toStatus, 'expired');
    assert.match(expired.reason, /grace/i);
    // idempotent: running again records nothing
    await reconcileSubscriptions();
    assert.equal((await rawEvents()).length, 3);
  });

  test('an expired trial and a scheduled cancellation that took effect each record their own system event', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    await post('assign', { planId: String(paid._id) }, asPlatform(w.B._id));
    await post('cancel', {}, { as: w.ownerB });
    setNow(40);
    await reconcileSubscriptions();
    assert.deepEqual(await types(w.A._id), ['TRIAL_STARTED', 'SUBSCRIPTION_EXPIRED']);
    assert.deepEqual(await types(w.B._id), ['SUBSCRIPTION_ACTIVATED', 'CANCELLATION_REQUESTED', 'SUBSCRIPTION_CANCELLED']);
    assert.match((await rawEvents(w.A._id))[1].reason, /trial/i);
  });
});

describe('the history is append-only', () => {
  const make = () => recordEvent({ instituteId: w.A._id, type: 'TRIAL_STARTED', toStatus: 'trialing' }, { userId: String(w.ownerA._id), role: 'INSTITUTE_ADMIN' });

  test('records can be created but never changed or removed through the model', async () => {
    const e = await make();
    const rejectsAppendOnly = (err) => {
      assert.ok(err instanceof AppendOnlyError, `${err && err.name}: ${err && err.message}`);
      return true;
    };
    for (const run of [
      () => SubscriptionEvent.updateOne({ _id: e._id }, { $set: { type: 'PLAN_CHANGED' } }).byTenant(w.A._id),
      () => SubscriptionEvent.updateMany({}, { $set: { reason: 'tampered' } }).byTenant(w.A._id),
      () => SubscriptionEvent.findOneAndUpdate({ _id: e._id }, { $set: { reason: 'x' } }).byTenant(w.A._id),
      () => SubscriptionEvent.findOneAndReplace({ _id: e._id }, { type: 'PLAN_CHANGED' }).byTenant(w.A._id),
      () => SubscriptionEvent.replaceOne({ _id: e._id }, { type: 'PLAN_CHANGED' }).byTenant(w.A._id),
      () => SubscriptionEvent.deleteOne({ _id: e._id }).byTenant(w.A._id),
      () => SubscriptionEvent.deleteMany({}).byTenant(w.A._id),
      () => SubscriptionEvent.findOneAndDelete({ _id: e._id }).byTenant(w.A._id),
    ]) await assert.rejects(async () => run(), rejectsAppendOnly);

    const doc = await SubscriptionEvent.findById(e._id).byTenant(w.A._id);
    doc.reason = 'edited';
    await assert.rejects(() => doc.save(), rejectsAppendOnly);
    await assert.rejects(() => doc.deleteOne(), rejectsAppendOnly);
    assert.equal((await SubscriptionEvent.findById(e._id).byTenant(w.A._id)).reason, '');
  });

  test('events are tenant-scoped: queries must declare their institute', async () => {
    await make();
    for (const run of [() => SubscriptionEvent.find({}), () => SubscriptionEvent.countDocuments({}), () => SubscriptionEvent.aggregate([{ $match: {} }])]) {
      await assert.rejects(async () => run(), (err) => err instanceof TenantScopeError);
    }
    assert.equal(await SubscriptionEvent.countDocuments({}).byTenant(w.B._id), 0);
  });

  test('the model validates what is written: known types only, a user event needs a user, a system event has none', async () => {
    const base = { instituteId: w.A._id, actorType: 'system' };
    await assert.rejects(() => SubscriptionEvent.create({ ...base, type: 'PAYMENT_RECEIVED' }), (e) => e.name === 'ValidationError');
    await assert.rejects(() => SubscriptionEvent.create({ ...base, type: 'TRIAL_STARTED', actorType: 'user' }), (e) => !!e.errors.actorId);
    await assert.rejects(() => SubscriptionEvent.create({ ...base, type: 'TRIAL_STARTED', actorId: w.ownerA._id }), (e) => !!e.errors.actorId);
    await assert.rejects(() => SubscriptionEvent.create({ ...base, type: 'TRIAL_STARTED', toStatus: 'deleted' }), (e) => !!e.errors.toStatus);
    await assert.rejects(() => SubscriptionEvent.create({ ...base, type: 'TRIAL_STARTED', reason: 'x'.repeat(501) }), (e) => !!e.errors.reason);
    await assert.rejects(() => recordEvent({ instituteId: w.A._id, type: 'NOT_A_TYPE' }, null), TypeError);
  });

  test('there is no HTTP endpoint that creates, edits or deletes events', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    const [e] = await rawEvents();
    const before = await SubscriptionEvent.countDocuments({}).byTenant(w.A._id);
    for (const user of [w.ownerA, w.superAdmin]) {
      for (const [method, path, body] of [
        ['post', '/api/subscription/events', { type: 'SUBSCRIPTION_ACTIVATED', instituteId: String(w.B._id) }],
        ['put', `/api/subscription/events/${e._id}`, { type: 'PLAN_CHANGED' }],
        ['patch', `/api/subscription/events/${e._id}`, { reason: 'tampered' }],
        ['delete', `/api/subscription/events/${e._id}`],
        ['delete', '/api/subscription/events'],
        ['post', '/api/subscriptions/events', {}],
      ]) {
        const res = await http[method](path, { as: user, body, headers: user === w.superAdmin ? { 'X-Institute-Id': String(w.A._id) } : {} });
        assert.ok([404, 405].includes(res.status), `${method} ${path} → ${res.status}`);
      }
    }
    assert.equal(await SubscriptionEvent.countDocuments({}).byTenant(w.A._id), before);
  });
});

describe('an event that cannot be recorded is not applied (compensation)', () => {
  const failRecording = (t) => t.mock.method(SubscriptionEvent, 'create', async () => { throw new Error('disk full'); });

  test('a transition is rolled back and the caller gets a generic error', async (t) => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const before = await Subscription.findOne({}).byTenant(w.A._id).lean();
    failRecording(t);
    const res = await post('pause', {}, asPlatform());
    assert.equal(res.status, 500);
    assert.equal(res.body.code, 'AUDIT_FAILED');
    assert.ok(!/disk full/i.test(res.text));
    const after = await Subscription.findOne({}).byTenant(w.A._id).lean();
    assert.equal(after.status, 'active');
    assert.equal(after.pausedAt, null);
    assert.equal(String(after.updatedBy), String(before.updatedBy));
  });

  test('a scheduled cancellation is rolled back', async (t) => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    failRecording(t);
    assert.equal((await post('cancel', {}, { as: w.ownerA })).status, 500);
    const row = await Subscription.findOne({}).byTenant(w.A._id).lean();
    assert.equal(row.cancelAtPeriodEnd, false);
    assert.equal(row.cancelledAt, null);
  });

  test('a new subscription is removed again', async (t) => {
    failRecording(t);
    assert.equal((await post('trial', { planId: String(paid._id) }, { as: w.ownerA })).status, 500);
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 0);
    t.mock.restoreAll();
    assert.equal((await post('trial', { planId: String(paid._id) }, { as: w.ownerA })).status, 201); // and it can be retried
  });

  test('a system lapse is rolled back so the next reconcile retries it', async (t) => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    setNow(30);
    failRecording(t);
    await assert.rejects(() => reconcileSubscriptions(), (e) => e.errorCode === 'AUDIT_FAILED');
    assert.equal((await Subscription.findOne({}).byTenant(w.A._id).lean()).status, 'trialing');
    t.mock.restoreAll();
    assert.equal((await reconcileSubscriptions()).changed, 1);
    assert.deepEqual(await types(), ['TRIAL_STARTED', 'SUBSCRIPTION_EXPIRED']);
  });
});

describe('reading the history', () => {
  test('an institute admin sees their own history, newest first, without internal actor details', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    setNow(1);
    await post('activate', { reason: 'internal note about a payment dispute' }, asPlatform());
    setNow(2);
    await post('cancel', { reason: 'We are closing' }, { as: w.ownerA });
    const list = await events();
    assert.deepEqual(list.map((e) => e.type), ['CANCELLATION_REQUESTED', 'SUBSCRIPTION_ACTIVATED', 'TRIAL_STARTED']);
    assert.deepEqual(list.map((e) => e.by), ['institute', 'platform', 'institute']);
    assert.equal(list[0].reason, 'We are closing'); // their own words
    assert.equal(list[1].reason, ''); // the platform's internal note is not shown
    for (const e of list) {
      for (const hidden of ['actorId', 'actorRole', 'subscriptionId', 'instituteId', 'actorType', '__v', '_id']) assert.ok(!(hidden in e), hidden);
    }
    assert.equal(list[2].toPlan.code, 'PAID');
  });

  test('a platform admin sees the full record for the named institute', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    setNow(1);
    await post('activate', { reason: 'paid by bank transfer' }, asPlatform());
    const list = await events(asPlatform());
    assert.equal(list[0].reason, 'paid by bank transfer');
    assert.equal(list[0].actorRole, 'SUPER_ADMIN');
    assert.equal(list[0].actorId, String(w.superAdmin._id));
    assert.ok(list[0].subscriptionId);
  });

  test('institutes only ever see their own events', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    await post('trial', { planId: String(paid._id) }, { as: w.ownerB });
    assert.equal((await events({ as: w.ownerA })).length, 1);
    assert.equal((await events({ as: w.ownerB })).length, 1);
    // naming another institute does nothing for a non-platform caller
    assert.equal((await events({ as: w.ownerA, headers: { 'X-Institute-Id': String(w.B._id) } })).length, 1);
    const sneaky = await events({ as: w.ownerA, headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(sneaky[0].toPlan.code, 'PAID');
  });

  test('role gates and pagination', async () => {
    for (const user of [w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) assert.equal((await http.get('/api/subscription/events', { as: user })).status, 403);
    assert.equal((await http.get('/api/subscription/events')).status, 401);
    await post('assign', { planId: String(paid._id) }, asPlatform());
    for (let i = 0; i < 3; i += 1) {
      setNow(i + 1);
      await post('pause', {}, asPlatform());
      await post('activate', {}, asPlatform());
    }
    const page = await http.get('/api/subscription/events?limit=3&page=2', { as: w.ownerA });
    assert.equal(page.body.data.events.length, 3);
    assert.deepEqual(page.body.data.pagination, { total: 7, page: 2, limit: 3, pages: 3 });
    for (const q of ['page=0', 'limit=500', 'limit=x', 'page[$gt]=1']) assert.equal((await http.get(`/api/subscription/events?${q}`, { as: w.ownerA })).status, 400, q);
  });
});

describe('plan change requests (institute admin)', () => {
  test('a request is recorded and changes nothing', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const res = await post('plan-change-request', { planId: String(pro._id), reason: 'We opened two more branches' }, { as: w.ownerA });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.requested, true);
    assert.equal(res.body.data.subscription.plan.code, 'PAID'); // still the old plan
    const [req] = (await rawEvents()).slice(-1);
    assert.equal(req.type, 'PLAN_CHANGE_REQUESTED');
    assert.equal(String(req.fromPlanId), String(paid._id));
    assert.equal(String(req.toPlanId), String(pro._id));
    assert.equal(req.reason, 'We opened two more branches');
    assert.equal(req.actorRole, 'INSTITUTE_ADMIN');
    assert.equal((await Subscription.findOne({}).byTenant(w.A._id).lean()).planId.toString(), String(paid._id));
  });

  test('rules: not the same plan, only offered plans, one request per plan per day', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const same = await post('plan-change-request', { planId: String(paid._id) }, { as: w.ownerA });
    assert.equal(same.status, 409);
    assert.equal(same.body.code, 'SAME_PLAN');
    const draft = await createPlan({ code: 'DRAFT', status: 'inactive' });
    assert.equal((await post('plan-change-request', { planId: String(draft._id) }, { as: w.ownerA })).status, 404);
    assert.equal((await post('plan-change-request', { planId: String(pro._id) }, { as: w.ownerA })).status, 201);
    const dup = await post('plan-change-request', { planId: String(pro._id) }, { as: w.ownerA });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.code, 'REQUEST_ALREADY_PENDING');
    setNow(2);
    assert.equal((await post('plan-change-request', { planId: String(pro._id) }, { as: w.ownerA })).status, 201); // a day later: fine
    assert.equal((await post('plan-change-request', { planId: String(free._id) }, { as: w.ownerA })).status, 201); // another plan: fine
  });

  test('an institute with no current subscription can still ask for one (e.g. after an expiry)', async () => {
    const res = await post('plan-change-request', { planId: String(paid._id) }, { as: w.ownerA });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const [e] = await rawEvents();
    assert.equal(e.subscriptionId, null);
    assert.equal(e.fromStatus, null);
    assert.equal(String(e.toPlanId), String(paid._id));
  });

  test('only institute admins may ask; the body is a plan and a reason, nothing more', async () => {
    for (const user of [w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) assert.equal((await post('plan-change-request', { planId: String(pro._id) }, { as: user })).status, 403);
    assert.equal((await post('plan-change-request', { planId: String(pro._id) })).status, 401);
    for (const extra of [{ status: 'active' }, { force: true }, { price: 0 }, { instituteId: String(w.B._id) }, { entitlements: {} }]) {
      assert.equal((await post('plan-change-request', { planId: String(pro._id), ...extra }, { as: w.ownerA })).status, 400, JSON.stringify(extra));
    }
    assert.equal((await post('plan-change-request', { planId: String(pro._id), reason: 'x'.repeat(501) }, { as: w.ownerA })).status, 400);
    assert.equal(await SubscriptionEvent.countDocuments({}).byTenant(w.A._id), 0);
  });
});

describe('applying a plan change (platform)', () => {
  test('moves the subscription to the new plan; period and status are untouched; recorded as PLAN_CHANGED', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    const before = await Subscription.findOne({}).byTenant(w.A._id).lean();
    setNow(3);
    const res = await post('change-plan', { planId: String(pro._id), reason: 'Upgrade agreed by phone' }, asPlatform());
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const s = res.body.data.subscription;
    assert.equal(s.plan.code, 'PRO');
    assert.equal(s.status, 'active');
    assert.equal(new Date(s.currentPeriodEnd).toISOString(), new Date(before.currentPeriodEnd).toISOString());
    const [last] = (await rawEvents()).slice(-1);
    assert.equal(last.type, 'PLAN_CHANGED');
    assert.equal(String(last.fromPlanId), String(paid._id));
    assert.equal(String(last.toPlanId), String(pro._id));
    assert.equal(last.fromStatus, 'active');
    assert.equal(last.toStatus, 'active');
    assert.equal(last.reason, 'Upgrade agreed by phone');
  });

  test('a trial can change plan too and keeps its trial window', async () => {
    await post('trial', { planId: String(paid._id) }, { as: w.ownerA });
    const res = await post('change-plan', { planId: String(pro._id) }, asPlatform());
    assert.equal(res.body.data.subscription.status, 'trialing');
    assert.equal(res.body.data.subscription.plan.code, 'PRO');
    assert.equal(new Date(res.body.data.subscription.trialEnd).toISOString(), new Date(BASE.getTime() + 14 * DAY).toISOString());
  });

  test('refusals: same plan, hidden plan, paused / ended subscription, no subscription', async () => {
    assert.equal((await post('change-plan', { planId: String(pro._id) }, asPlatform())).body.code, 'NO_SUBSCRIPTION');
    await post('assign', { planId: String(paid._id) }, asPlatform());
    assert.equal((await post('change-plan', { planId: String(paid._id) }, asPlatform())).body.code, 'SAME_PLAN');
    const draft = await createPlan({ code: 'DRAFT', status: 'inactive' });
    assert.equal((await post('change-plan', { planId: String(draft._id) }, asPlatform())).body.code, 'PLAN_NOT_AVAILABLE');
    await post('pause', {}, asPlatform());
    assert.equal((await post('change-plan', { planId: String(pro._id) }, asPlatform())).body.code, 'INVALID_STATE');
    assert.equal((await Subscription.findOne({}).byTenant(w.A._id).lean()).planId.toString(), String(paid._id));
  });

  test('platform only — institute admins cannot apply a change, even the one they asked for', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    await post('plan-change-request', { planId: String(pro._id) }, { as: w.ownerA });
    for (const user of [w.ownerA, w.adminA1, w.tutorA1]) assert.equal((await post('change-plan', { planId: String(pro._id) }, { as: user })).status, 403);
    assert.equal((await Subscription.findOne({}).byTenant(w.A._id).lean()).planId.toString(), String(paid._id));
  });

  test('the body: planId, optional reason and force — nothing else', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    for (const extra of [{ status: 'active' }, { priceMinor: 1 }, { currency: 'USD' }, { entitlements: { 'branches.max': 999 } }, { instituteId: String(w.B._id) }, { force: 'yes' }]) {
      assert.equal((await post('change-plan', { planId: String(pro._id), ...extra }, asPlatform())).status, 400, JSON.stringify(extra));
    }
    assert.equal((await post('change-plan', {}, asPlatform())).status, 400);
    assert.equal((await post('change-plan', { planId: 'nope' }, asPlatform())).status, 400);
  });

  test('a plan referenced by a subscription cannot be repriced afterwards (history is protected)', async () => {
    await post('assign', { planId: String(paid._id) }, asPlatform());
    await post('change-plan', { planId: String(pro._id) }, asPlatform());
    // `paid` is still referenced by the PLAN_CHANGED history? No — plans are frozen while a *subscription* references them:
    assert.equal((await http.patch(`/api/plans/${pro._id}`, { as: w.superAdmin, body: { priceMinor: 1 } })).body.code, 'PLAN_IN_USE');
    assert.equal((await http.patch(`/api/plans/${paid._id}`, { as: w.superAdmin, body: { priceMinor: 1 } })).status, 200); // no subscription references it any more
  });
});
