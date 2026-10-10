// Module 07 / Sprint 02 — Plan data model: validation, uniqueness, immutability, money representation.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src } = require('../helpers/server');

const Plan = src('models/Plan');

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan);
});
after(db.disconnect);
beforeEach(db.clear);

const valid = (extra = {}) => ({ name: 'Starter', code: 'STARTER', currency: 'INR', priceMinor: 99900, ...extra });

const rejects = async (data, path) => {
  await assert.rejects(
    () => Plan.create(data),
    (err) => {
      assert.equal(err.name, 'ValidationError');
      assert.ok(err.errors[path], `expected a validation error on "${path}", got: ${Object.keys(err.errors)}`);
      return true;
    }
  );
};

describe('defaults', () => {
  test('a new plan is an inactive monthly draft with no trial', async () => {
    const p = await Plan.create(valid());
    assert.equal(p.status, 'inactive');
    assert.equal(p.billingInterval, 'monthly');
    assert.equal(p.trialDays, 0);
    assert.equal(p.sortOrder, 100);
    assert.equal(p.description, '');
    assert.equal(p.priceMinor, 99900);
  });

  test('code is upper-cased and trimmed; currency upper-cased', async () => {
    const p = await Plan.create(valid({ code: ' pro_plus ', currency: 'usd' }));
    assert.equal(p.code, 'PRO_PLUS');
    assert.equal(p.currency, 'USD');
  });

  test('price may be null (custom pricing) or zero (free)', async () => {
    assert.equal((await Plan.create(valid({ code: 'CUSTOM', priceMinor: null }))).priceMinor, null);
    assert.equal((await Plan.create(valid({ code: 'FREE', priceMinor: 0 }))).priceMinor, 0);
  });
});

describe('validation', () => {
  test('requires name, code and currency', async () => {
    await rejects(valid({ name: undefined }), 'name');
    await rejects(valid({ code: undefined }), 'code');
    await rejects(valid({ currency: undefined }), 'currency');
  });

  for (const bad of ['', 'A', '1PLAN', 'has space', 'dash-ed', 'x'.repeat(33), 'ÀB', '_X']) {
    test(`rejects plan code ${JSON.stringify(bad)}`, async () => {
      await rejects(valid({ code: bad }), 'code');
    });
  }

  for (const good of ['FREE', 'AB', 'PRO_PLUS', 'A1', 'X'.repeat(32)]) {
    test(`accepts plan code ${JSON.stringify(good)}`, async () => {
      assert.equal((await Plan.create(valid({ code: good }))).code, good);
    });
  }

  test('name length bounds', async () => {
    await rejects(valid({ name: 'A' }), 'name');
    await rejects(valid({ name: 'x'.repeat(101) }), 'name');
    await Plan.create(valid({ name: 'x'.repeat(100), code: 'LONGNAME' }));
  });

  test('money is whole minor units: floats, negatives and strings are refused', async () => {
    for (const [i, price] of [99900.5, -1, NaN, Infinity, 1_000_000_000_001, 2 ** 53].entries()) {
      await rejects(valid({ code: `P${i}`, priceMinor: price }), 'priceMinor');
    }
  });

  test('currency must be a real ISO-4217 code', async () => {
    for (const [i, bad] of ['RUPEE', 'ZZZ', 'IN', '123', ''].entries()) {
      await rejects(valid({ code: `C${i}`, currency: bad }), 'currency');
    }
    for (const [i, ok] of ['INR', 'USD', 'EUR', 'JPY'].entries()) {
      assert.equal((await Plan.create(valid({ code: `OK${i}`, currency: ok }))).currency, ok);
    }
  });

  test('trial days: whole numbers 0–365', async () => {
    await Plan.create(valid({ code: 'T0', trialDays: 0 }));
    await Plan.create(valid({ code: 'T365', trialDays: 365 }));
    for (const [i, bad] of [-1, 366, 1.5, NaN].entries()) await rejects(valid({ code: `TB${i}`, trialDays: bad }), 'trialDays');
  });

  test('status and billing interval are controlled vocabularies', async () => {
    for (const status of ['active', 'inactive', 'archived']) {
      assert.equal((await Plan.create(valid({ code: `S${status.length}${status[0]}`, status }))).status, status);
    }
    await rejects(valid({ code: 'BAD1', status: 'deleted' }), 'status');
    await rejects(valid({ code: 'BAD2', billingInterval: 'weekly' }), 'billingInterval');
    for (const interval of ['monthly', 'yearly']) {
      assert.equal((await Plan.create(valid({ code: `I${interval[0]}`, billingInterval: interval }))).billingInterval, interval);
    }
  });

  test('sort order bounds', async () => {
    await rejects(valid({ code: 'SO1', sortOrder: -1 }), 'sortOrder');
    await rejects(valid({ code: 'SO2', sortOrder: 1001 }), 'sortOrder');
    await rejects(valid({ code: 'SO3', sortOrder: 1.5 }), 'sortOrder');
  });
});

describe('uniqueness and immutability', () => {
  test('plan code is unique platform-wide (case-insensitively, via upper-casing)', async () => {
    await Plan.create(valid());
    await assert.rejects(() => Plan.create(valid({ name: 'Other', code: 'starter' })), (e) => e.code === 11000);
  });

  test('code cannot be changed after creation', async () => {
    const p = await Plan.create(valid());
    await Plan.updateOne({ _id: p._id }, { $set: { code: 'HACKED', name: 'Renamed' } });
    const loaded = await Plan.findById(p._id);
    assert.equal(loaded.code, 'STARTER');
    assert.equal(loaded.name, 'Renamed'); // other fields still update
    loaded.code = 'HACKED2';
    await loaded.save();
    assert.equal((await Plan.findById(p._id)).code, 'STARTER');
  });

  test('indexes exist', async () => {
    const names = (await Plan.collection.indexes()).map((i) => i.name);
    assert.ok(names.includes('idx_plan_code_unique'));
    assert.ok(names.includes('idx_plan_status_sort'));
  });
});
