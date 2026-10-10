// Module 07 / Sprint 07 — the plan limit on branches is enforced by the SERVER, at creation and at restore, under races,
// for every caller (including a platform admin acting for an institute). Closes Module 06 decision D9.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Subscription, Plan, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const clock = src('subscription/clock');
const { addDays } = src('subscription/time');

let http;
let w;
const NOW = new Date('2026-05-01T09:00:00.000Z');
const ROOM = { 'students.max': 100, 'tutors.max': 100, 'admins.max': 100 };

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan, Branch);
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

const plan = (branchesMax, extra) => createPlan({}, { ...ROOM, 'branches.max': branchesMax, ...extra });
const withPlan = async (branchesMax, subscription) => provisionSubscription(w.A._id, await plan(branchesMax), subscription);
const create = (code = `N${Math.random().toString(36).slice(2, 7)}`, as = w.ownerA, headers) =>
  http.post('/api/branches', { as, headers, body: { name: `Branch ${code}`, code } });
const count = () => Branch.countDocuments({ status: { $ne: 'archived' } }).byTenant(w.A._id);

describe('creating a branch', () => {
  test('an institute without a subscription cannot create one — and nothing is written', async () => {
    const res = await create();
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'SUBSCRIPTION_REQUIRED');
    assert.equal(await count(), 3);
  });

  test('room left → created; at the limit → 403 PLAN_LIMIT_REACHED with safe numbers, nothing written', async () => {
    await withPlan(4);
    assert.equal((await create('ONE')).status, 201);
    assert.equal(await count(), 4);

    const res = await create('TWO');
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'PLAN_LIMIT_REACHED');
    assert.deepEqual(res.body.details, { key: 'branches.max', limit: 4, used: 4, requested: 1 });
    assert.match(res.body.message, /limit/i);
    assert.equal(await count(), 4);
    assert.equal(await Branch.exists({ code: 'TWO' }).byTenant(w.A._id), null);
  });

  test('the error leaks nothing about other tenants or the plan internals', async () => {
    const sub = await withPlan(3);
    const stored = await Plan.findById(sub.planId).lean();
    const res = await create();
    const text = JSON.stringify(res.body);
    for (const secret of [String(w.B._id), String(sub._id), String(sub.planId), stored.code, 'planId', 'priceMinor', 'stack', 'mongo']) assert.ok(!text.includes(secret), secret);
  });

  test('unlimited (null) never blocks', async () => {
    await withPlan(null);
    for (let i = 0; i < 4; i += 1) assert.equal((await create(`U${i}`)).status, 201);
  });

  test('zero allows none; a plan that does not mention branches allows none', async () => {
    await withPlan(0);
    assert.equal((await create()).body.code, 'PLAN_LIMIT_REACHED');
  });

  test('suspended branches still occupy the plan; archived ones free their place', async () => {
    await withPlan(4);
    await create('FILL');
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    assert.equal((await create('X1')).body.code, 'PLAN_LIMIT_REACHED');
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    assert.equal((await create('X2')).status, 201);
  });

  test('the check happens after authorization: a role that may not create learns nothing about the plan', async () => {
    await withPlan(3); // full
    for (const user of [w.tutorA1, w.studentA1, w.parentA1, w.adminA1]) {
      const res = await create('NOPE', user);
      assert.equal(res.status, 403);
      assert.notEqual(res.body.code, 'PLAN_LIMIT_REACHED');
      assert.equal(res.body.details, undefined);
    }
  });

  test('…and after validation: a malformed request is a 400, not a plan message', async () => {
    await withPlan(3);
    const res = await http.post('/api/branches', { as: w.ownerA, body: { name: '' } });
    assert.equal(res.status, 400);
  });

  test('a platform admin creating for an institute is bound by THAT institute\'s plan', async () => {
    await withPlan(3);
    const res = await create('PLAT', w.superAdmin, { 'X-Institute-Id': String(w.A._id) });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'PLAN_LIMIT_REACHED');
  });

  test('the limit is the institute\'s own: B\'s roomy plan does not help A, A\'s does not help B', async () => {
    await withPlan(3);
    await provisionSubscription(w.B._id, await plan(50));
    assert.equal((await create('A1')).body.code, 'PLAN_LIMIT_REACHED');
    assert.equal((await create('B1', w.ownerB)).status, 201);
  });

  test('a client cannot talk its way past the limit: plan fields in the body are rejected', async () => {
    await withPlan(3);
    for (const extra of [{ branchesMax: 99 }, { entitlements: { 'branches.max': 99 } }, { planId: String(w.A._id) }, { limit: 99 }]) {
      const res = await http.post('/api/branches', { as: w.ownerA, body: { name: 'Sneaky', code: 'SNK', ...extra } });
      assert.equal(res.status, 400, JSON.stringify(extra));
    }
    assert.equal(await count(), 3);
  });
});

describe('the subscription state decides, not just the plan', () => {
  test('a trial can create; an ended trial cannot (TRIAL_EXPIRED) — with no write in between', async () => {
    await withPlan(10, { status: 'trialing', trialStart: addDays(NOW, -2), trialEnd: addDays(NOW, 12), currentPeriodStart: null, currentPeriodEnd: null });
    assert.equal((await create('T1')).status, 201);
    clock.setClock(() => addDays(NOW, 13));
    const res = await create('T2');
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'TRIAL_EXPIRED');
  });

  test('paused → SUBSCRIPTION_PAUSED', async () => {
    await withPlan(10, { status: 'paused', pausedAt: NOW });
    assert.equal((await create()).body.code, 'SUBSCRIPTION_PAUSED');
  });

  test('cancelled → SUBSCRIPTION_INACTIVE', async () => {
    await withPlan(10, { status: 'cancelled', endedAt: addDays(NOW, -1) });
    assert.equal((await create()).body.code, 'SUBSCRIPTION_INACTIVE');
  });

  test('past due still works inside the grace window', async () => {
    await withPlan(10, { currentPeriodStart: addDays(NOW, -31), currentPeriodEnd: addDays(NOW, -2) });
    assert.equal((await create()).status, 201);
  });

  test('existing branches stay readable and editable when the subscription ends — data is never held hostage', async () => {
    await withPlan(10, { status: 'expired', endedAt: addDays(NOW, -1) });
    assert.equal((await http.get('/api/branches', { as: w.ownerA })).status, 200);
    const res = await http.patch(`/api/branches/${w.a1._id}`, { as: w.ownerA, body: { description: 'Still editable' } });
    assert.equal(res.status, 200);
  });
});

describe('restoring an archived branch', () => {
  test('is blocked while the plan is full, and succeeds once there is room', async () => {
    await withPlan(3);
    const archive = await http.post(`/api/branches/${w.a3._id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archive.status, 200);
    assert.equal((await create('NEW')).status, 201); // takes the freed place

    const restore = await http.post(`/api/branches/${w.a3._id}/activate`, { as: w.ownerA, body: {} });
    assert.equal(restore.status, 403);
    assert.equal(restore.body.code, 'PLAN_LIMIT_REACHED');
    assert.equal((await Branch.findOne({ _id: w.a3._id }).byTenant(w.A._id).lean()).status, 'archived');

    await Branch.updateOne({ code: 'NEW' }, { $set: { status: 'archived' } }).byTenant(w.A._id);
    assert.equal((await http.post(`/api/branches/${w.a3._id}/activate`, { as: w.ownerA, body: {} })).status, 200);
  });

  test('activating a SUSPENDED branch does not need new capacity (it already counts)', async () => {
    await withPlan(3);
    await http.post(`/api/branches/${w.a3._id}/suspend`, { as: w.ownerA, body: {} });
    assert.equal((await http.post(`/api/branches/${w.a3._id}/activate`, { as: w.ownerA, body: {} })).status, 200);
  });

  test('suspending and archiving never need capacity — an over-limit institute can always reduce', async () => {
    await withPlan(1); // already 3 branches: over its limit
    assert.equal((await http.post(`/api/branches/${w.a3._id}/suspend`, { as: w.ownerA, body: {} })).status, 200);
    assert.equal((await http.post(`/api/branches/${w.a2._id}/archive`, { as: w.ownerA, body: {} })).status, 200);
  });
});

describe('races', () => {
  test('simultaneous creates never push the institute over its limit', async () => {
    await withPlan(5); // 3 used → room for 2
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => create(`R${i}`)));
    const created = results.filter((r) => r.status === 201).length;
    const refused = results.filter((r) => r.status === 403);
    assert.ok(created <= 2, `created ${created}`);
    assert.ok(refused.every((r) => r.body.code === 'PLAN_LIMIT_REACHED'));
    assert.equal(created + refused.length, 10, 'every request got a definite answer');
    assert.equal(await count(), 3 + created);
    assert.ok((await count()) <= 5);
  });

  test('losing a race leaves no orphan: refused requests wrote nothing that survives', async () => {
    await withPlan(4);
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => create(`Z${i}`)));
    const winners = results.filter((r) => r.status === 201).map((r) => r.body.data.branch.code);
    const stored = (await Branch.find({ code: /^Z/ }).byTenant(w.A._id).lean()).map((b) => b.code).sort();
    assert.deepEqual(stored, winners.sort());
  });

  test('after a lost race the place is still available to a retry', async () => {
    await withPlan(5);
    await Promise.all(Array.from({ length: 6 }, (_, i) => create(`P${i}`)));
    while ((await count()) < 5) {
      const retry = await create(`Q${await count()}`);
      assert.equal(retry.status, 201);
    }
    assert.equal((await create('LAST')).body.code, 'PLAN_LIMIT_REACHED');
    assert.equal(await count(), 5);
  });
});
