// Module 07 / Sprint 03 — PlanEntitlement model: catalog-bound, typed, unique per plan, no accidental "unlimited".

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { PlanEntitlement, createPlan, Plan } = require('../helpers/factories');
const { src } = require('../helpers/server');

const { replacePlanEntitlements, parseEntitlementInput, resolveFromRows, loadPlanEntitlementRows } = src('subscription/entitlements');

let plan;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  plan = await createPlan({}, {});
});

const rejects = async (data, path) => {
  await assert.rejects(
    () => PlanEntitlement.create({ planId: plan._id, ...data }),
    (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors[path], `expected an error on "${path}", got: ${Object.keys(err.errors)}`);
      return true;
    }
  );
};

describe('shape', () => {
  test('a boolean and a numeric entitlement are accepted', async () => {
    await PlanEntitlement.create({ planId: plan._id, key: 'ai_assistant.enabled', type: 'boolean', enabled: true });
    await PlanEntitlement.create({ planId: plan._id, key: 'branches.max', type: 'number', limit: 5 });
    assert.equal(await PlanEntitlement.countDocuments({ planId: plan._id }), 2);
  });

  test('explicit null is "unlimited"; a forgotten limit is refused, never silently unlimited', async () => {
    const unlimited = await PlanEntitlement.create({ planId: plan._id, key: 'students.max', type: 'number', limit: null });
    assert.equal(unlimited.limit, null);
    await rejects({ key: 'tutors.max', type: 'number' }, 'limit');
  });

  test('keys must be in the catalog', async () => {
    for (const key of ['hack.enabled', 'branches.min', 'constructor', '']) await rejects({ key, type: 'boolean', enabled: true }, 'key');
  });

  test('the type must match the catalog entry', async () => {
    await rejects({ key: 'branches.max', type: 'boolean', enabled: true }, 'type');
    await rejects({ key: 'ai_assistant.enabled', type: 'number', limit: 3 }, 'type');
  });

  test('a boolean needs true/false and has no limit; a number has no on/off value', async () => {
    await rejects({ key: 'ai_assistant.enabled', type: 'boolean' }, 'enabled');
    await rejects({ key: 'ai_assistant.enabled', type: 'boolean', enabled: true, limit: 5 }, 'limit');
    await rejects({ key: 'branches.max', type: 'number', limit: 5, enabled: true }, 'enabled');
  });

  test('limits are whole numbers within range', async () => {
    for (const [i, bad] of [-1, 1.5, 1_000_000_001, NaN].entries()) {
      await assert.rejects(() => PlanEntitlement.create({ planId: plan._id, key: ['branches.max', 'students.max', 'tutors.max', 'admins.max'][i], type: 'number', limit: bad }));
    }
    await PlanEntitlement.create({ planId: plan._id, key: 'storage.max', type: 'number', limit: 0 });
    await PlanEntitlement.create({ planId: plan._id, key: 'admins.max', type: 'number', limit: 1_000_000_000 });
  });
});

describe('uniqueness and ownership', () => {
  test('one value per (plan, key)', async () => {
    await PlanEntitlement.create({ planId: plan._id, key: 'branches.max', type: 'number', limit: 1 });
    await assert.rejects(() => PlanEntitlement.create({ planId: plan._id, key: 'branches.max', type: 'number', limit: 2 }), (e) => e.code === 11000);
    const other = await createPlan({}, {});
    await PlanEntitlement.create({ planId: other._id, key: 'branches.max', type: 'number', limit: 2 }); // another plan: fine
  });

  test('planId cannot be moved to another plan', async () => {
    const other = await createPlan({}, {});
    const row = await PlanEntitlement.create({ planId: plan._id, key: 'branches.max', type: 'number', limit: 1 });
    await PlanEntitlement.updateOne({ _id: row._id }, { $set: { planId: other._id } });
    assert.equal(String((await PlanEntitlement.findById(row._id)).planId), String(plan._id));
  });
});

describe('replacePlanEntitlements', () => {
  const set = async (input) => replacePlanEntitlements(plan._id, parseEntitlementInput(input));
  const resolved = async () => resolveFromRows(await loadPlanEntitlementRows(plan._id));

  test('replaces the whole set: keys that are not listed disappear (and resolve to false / 0)', async () => {
    await set({ 'branches.max': 5, 'students.max': 100, 'ai_assistant.enabled': true });
    await set({ 'branches.max': 8, 'online_classes.enabled': true });
    const r = await resolved();
    assert.equal(r['branches.max'].limit, 8);
    assert.equal(r['online_classes.enabled'].enabled, true);
    assert.equal(r['students.max'].limit, 0);
    assert.equal(r['ai_assistant.enabled'].enabled, false);
    assert.equal(await PlanEntitlement.countDocuments({ planId: plan._id }), 2);
  });

  test('is idempotent', async () => {
    await set({ 'branches.max': 5 });
    await set({ 'branches.max': 5 });
    assert.equal(await PlanEntitlement.countDocuments({ planId: plan._id }), 1);
  });

  test('can flip a key between unlimited and a number', async () => {
    await set({ 'students.max': null });
    assert.equal((await resolved())['students.max'].limit, null);
    await set({ 'students.max': 10 });
    assert.equal((await resolved())['students.max'].limit, 10);
    const row = (await loadPlanEntitlementRows(plan._id))[0];
    assert.ok(!('enabled' in row), 'a numeric row must not carry a boolean value');
  });

  test('an empty set removes everything; other plans are untouched', async () => {
    const other = await createPlan({}, { 'branches.max': 3 });
    await set({ 'branches.max': 5 });
    await set({});
    assert.equal(await PlanEntitlement.countDocuments({ planId: plan._id }), 0);
    assert.equal(await PlanEntitlement.countDocuments({ planId: other._id }), 1);
  });
});
