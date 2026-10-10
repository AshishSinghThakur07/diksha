// Module 07 / Sprint 03 — the entitlement catalog and the pure resolution from stored rows.
// Deny-by-default: what a plan does not define is OFF / zero; only an EXPLICIT null means unlimited.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { ENTITLEMENT_CATALOG, ENTITLEMENT_KEYS, MAX_LIMIT, isCatalogKey, catalogEntry, listCatalog } = src('subscription/catalog');
const { resolveFromRows, toEntitlementList, parseEntitlementInput } = src('subscription/entitlements');
const { DEV_PLANS } = require('../../server/seeds/devPlans');

describe('catalog invariants', () => {
  test('boolean keys end in .enabled, numeric keys end in .max', () => {
    for (const key of ENTITLEMENT_KEYS) {
      const { type } = ENTITLEMENT_CATALOG[key];
      assert.match(key, type === 'boolean' ? /^[a-z_]+\.enabled$/ : /^[a-z_]+\.max$/, key);
    }
  });

  test('every entry is labelled; metered resources name a meter', () => {
    for (const key of ENTITLEMENT_KEYS) {
      assert.ok(ENTITLEMENT_CATALOG[key].label, key);
      assert.ok(['boolean', 'number'].includes(ENTITLEMENT_CATALOG[key].type), key);
    }
    assert.equal(ENTITLEMENT_CATALOG['branches.max'].meter, 'branches');
    assert.equal(ENTITLEMENT_CATALOG['storage.max'].meter, null); // nothing can count storage yet
  });

  test('prototype keys are not catalog keys', () => {
    for (const bad of ['constructor', '__proto__', 'toString', 'hasOwnProperty', '', null, undefined, 5, {}]) {
      assert.equal(isCatalogKey(bad), false, String(bad));
      assert.equal(catalogEntry(bad), null, String(bad));
    }
  });

  test('the catalog is frozen — nothing can add a capability at runtime', () => {
    assert.throws(() => { 'use strict'; ENTITLEMENT_CATALOG['hack.enabled'] = { type: 'boolean' }; }, TypeError);
    assert.throws(() => { 'use strict'; ENTITLEMENT_CATALOG['branches.max'].type = 'boolean'; }, TypeError);
  });

  test('listCatalog exposes UI metadata only (no internals)', () => {
    const list = listCatalog();
    assert.equal(list.length, ENTITLEMENT_KEYS.length);
    for (const item of list) assert.deepEqual(Object.keys(item).sort(), ['description', 'key', 'label', 'metered', 'type', 'unit']);
    assert.equal(list.find((i) => i.key === 'branches.max').metered, true);
  });
});

describe('resolveFromRows — deny by default', () => {
  test('no rows: every boolean is off and every limit is zero', () => {
    const r = resolveFromRows([]);
    assert.deepEqual(Object.keys(r), [...ENTITLEMENT_KEYS]);
    for (const key of ENTITLEMENT_KEYS) {
      if (ENTITLEMENT_CATALOG[key].type === 'boolean') assert.deepEqual(r[key], { type: 'boolean', enabled: false }, key);
      else assert.deepEqual(r[key], { type: 'number', limit: 0 }, key);
    }
  });

  test('defined rows win; undefined ones stay denied', () => {
    const r = resolveFromRows([
      { key: 'branches.max', type: 'number', limit: 5 },
      { key: 'ai_assistant.enabled', type: 'boolean', enabled: true },
    ]);
    assert.equal(r['branches.max'].limit, 5);
    assert.equal(r['ai_assistant.enabled'].enabled, true);
    assert.equal(r['students.max'].limit, 0);
    assert.equal(r['online_classes.enabled'].enabled, false);
  });

  test('only an explicit null means unlimited', () => {
    assert.equal(resolveFromRows([{ key: 'students.max', type: 'number', limit: null }])['students.max'].limit, null);
  });

  test('corrupt rows resolve to the denying default, never to "unlimited"', () => {
    const r = resolveFromRows([
      { key: 'branches.max', type: 'number' },                       // limit missing
      { key: 'students.max', type: 'number', limit: -5 },           // negative
      { key: 'tutors.max', type: 'number', limit: 1.5 },            // not an integer
      { key: 'admins.max', type: 'number', limit: '10' },           // wrong type
      { key: 'ai_assistant.enabled', type: 'boolean', enabled: 'yes' }, // truthy but not true
      { key: 'online_classes.enabled', type: 'boolean' },            // missing
      { key: 'not.in.catalog', type: 'number', limit: 99 },          // ignored entirely
    ]);
    for (const key of ['branches.max', 'students.max', 'tutors.max', 'admins.max']) assert.equal(r[key].limit, 0, key);
    assert.equal(r['ai_assistant.enabled'].enabled, false);
    assert.equal(r['online_classes.enabled'].enabled, false);
    assert.ok(!('not.in.catalog' in r));
  });

  test('toEntitlementList returns every key, in catalog order, with labels', () => {
    const list = toEntitlementList(resolveFromRows([{ key: 'branches.max', type: 'number', limit: null }]));
    assert.deepEqual(list.map((e) => e.key), [...ENTITLEMENT_KEYS]);
    const branches = list.find((e) => e.key === 'branches.max');
    assert.deepEqual(branches, { key: 'branches.max', label: 'Branches', type: 'number', unit: 'branches', limit: null, unlimited: true });
    const ai = list.find((e) => e.key === 'ai_assistant.enabled');
    assert.deepEqual(ai, { key: 'ai_assistant.enabled', label: 'AI assistant', type: 'boolean', unit: null, enabled: false });
  });
});

describe('parseEntitlementInput', () => {
  const errorsOf = (input) => {
    try {
      parseEntitlementInput(input);
    } catch (err) {
      assert.equal(err.statusCode, 400);
      return err.fieldErrors;
    }
    assert.fail(`expected a validation error for ${JSON.stringify(input)}`);
    return null;
  };

  test('accepts booleans, whole-number limits and null (unlimited)', () => {
    const rows = parseEntitlementInput({ 'branches.max': 3, 'students.max': null, 'storage.max': 0, 'ai_assistant.enabled': false, 'online_classes.enabled': true });
    assert.deepEqual(rows.sort((a, b) => a.key.localeCompare(b.key)), [
      { key: 'ai_assistant.enabled', type: 'boolean', enabled: false },
      { key: 'branches.max', type: 'number', limit: 3 },
      { key: 'online_classes.enabled', type: 'boolean', enabled: true },
      { key: 'storage.max', type: 'number', limit: 0 },
      { key: 'students.max', type: 'number', limit: null },
    ]);
  });

  test('an empty object is valid (a plan with no entitlements)', () => {
    assert.deepEqual(parseEntitlementInput({}), []);
  });

  test('unknown keys (including prototype keys) are rejected by name', () => {
    const e = errorsOf({ 'made.up': 1, constructor: 5, hasOwnProperty: true });
    for (const key of ['made.up', 'constructor', 'hasOwnProperty']) assert.ok(Object.hasOwn(e, key), key);
  });

  test('a __proto__ key in parsed JSON is rejected, not silently dropped', () => {
    const e = errorsOf(JSON.parse('{"__proto__": 1, "branches.max": 2}'));
    assert.ok(Object.hasOwn(e, '__proto__'));
  });

  test('wrong value types are rejected per key', () => {
    const e = errorsOf({
      'branches.max': '5', 'students.max': 5.5, 'tutors.max': -1, 'admins.max': MAX_LIMIT + 1, 'storage.max': true,
      'ai_assistant.enabled': 1, 'online_classes.enabled': null, 'advanced_reports.enabled': 'true',
    });
    for (const key of ['branches.max', 'students.max', 'tutors.max', 'admins.max', 'storage.max', 'ai_assistant.enabled', 'online_classes.enabled', 'advanced_reports.enabled']) {
      assert.ok(e[key], key);
    }
  });

  test('NaN, Infinity and objects are not limits', () => {
    const e = errorsOf({ 'branches.max': NaN, 'students.max': Infinity, 'tutors.max': { $gt: 0 }, 'admins.max': [1] });
    assert.equal(Object.keys(e).length, 4);
  });

  test('non-objects are rejected', () => {
    for (const bad of [null, undefined, 'x', 5, [], [{ key: 'branches.max' }]]) errorsOf(bad);
  });
});

describe('dev seed plans stay valid', () => {
  test('every placeholder plan uses only catalog keys with valid values', () => {
    for (const plan of DEV_PLANS) {
      const rows = parseEntitlementInput(plan.entitlements);
      assert.equal(rows.length, ENTITLEMENT_KEYS.length, `${plan.code} should state every entitlement explicitly`);
    }
  });

  test('placeholder pricing is flagged as such and uses integer minor units', () => {
    for (const plan of DEV_PLANS) {
      assert.ok(/placeholder/i.test(plan.description), plan.code);
      assert.ok(plan.priceMinor === null || Number.isSafeInteger(plan.priceMinor), plan.code);
    }
  });
});
