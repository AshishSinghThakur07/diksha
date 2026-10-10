// Module 06 / Sprint 07 — branch settings and inheritance:
//   branch override → institute setting → platform default

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Institute } = require('../helpers/factories');
const { resolveEffectiveSettings, PLATFORM_DEFAULTS } = require('../helpers/server').src('config/localization');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

const settingsOf = (branch, as, extra) => http.get(`/api/branches/${branch._id}/settings`, { as, ...extra });
const patch = (branch, as, body, extra) => http.patch(`/api/branches/${branch._id}/settings`, { as, body, ...extra });
const NONE = { language: null, timezone: null, currency: null, dateFormat: null, timeFormat: null };

describe('resolution (pure)', () => {
  test('no overrides → institute values where it has them, platform defaults otherwise', () => {
    const r = resolveEffectiveSettings({ language: 'hi', timezone: 'Asia/Dubai', currency: 'AED' }, NONE);
    assert.deepEqual(r.effective, { language: 'hi', timezone: 'Asia/Dubai', currency: 'AED', dateFormat: 'DD/MM/YYYY', timeFormat: '12h' });
    assert.deepEqual(r.sources, { language: 'institute', timezone: 'institute', currency: 'institute', dateFormat: 'platform', timeFormat: 'platform' });
    assert.deepEqual(r.overrides, NONE);
  });

  test('a branch override wins, key by key', () => {
    const r = resolveEffectiveSettings({ language: 'hi', timezone: 'Asia/Dubai', currency: 'AED' }, { ...NONE, timezone: 'UTC', timeFormat: '24h' });
    assert.equal(r.effective.timezone, 'UTC');
    assert.equal(r.effective.timeFormat, '24h');
    assert.equal(r.effective.language, 'hi');
    assert.equal(r.inherited.timezone, 'Asia/Dubai'); // what it falls back to when cleared
    assert.deepEqual(r.sources, { language: 'institute', timezone: 'branch', currency: 'institute', dateFormat: 'platform', timeFormat: 'branch' });
  });

  test('missing institute / branch settings fall back to platform defaults', () => {
    for (const [inst, br] of [[undefined, undefined], [null, null], [{}, {}]]) {
      const r = resolveEffectiveSettings(inst, br);
      assert.deepEqual(r.effective, PLATFORM_DEFAULTS);
      assert.ok(Object.values(r.sources).every((s) => s === 'platform'));
    }
  });
});

describe('reading', () => {
  test('a branch with no overrides inherits from its institute', async () => {
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.language': 'hi', 'settings.timezone': 'Asia/Dubai', 'settings.currency': 'AED' } });
    const res = await settingsOf(w.a1, w.ownerA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const s = res.body.data.settings;
    assert.deepEqual(s.overrides, NONE);
    assert.equal(s.effective.timezone, 'Asia/Dubai');
    assert.equal(s.effective.currency, 'AED');
    assert.equal(s.sources.currency, 'institute');
    assert.equal(s.effective.dateFormat, 'DD/MM/YYYY');
    assert.equal(s.sources.dateFormat, 'platform');
  });

  test('India defaults come from configuration, not from code paths: other countries work unchanged', async () => {
    await Institute.updateOne({ _id: w.B._id }, { $set: { 'settings.timezone': 'Europe/London', 'settings.currency': 'GBP', 'settings.language': 'en' } });
    const res = await settingsOf(w.b1, w.ownerB);
    assert.equal(res.body.data.settings.effective.timezone, 'Europe/London');
    assert.equal(res.body.data.settings.effective.currency, 'GBP');
  });

  test('everyone who can read the branch can read its settings; nobody else', async () => {
    for (const user of [w.ownerA, w.adminA1, w.tutorA1, w.studentA1, w.parentA1]) {
      assert.equal((await settingsOf(w.a1, user)).status, 200, user.role);
    }
    assert.equal((await settingsOf(w.a2, w.adminA1)).status, 404);
    assert.equal((await settingsOf(w.a2, w.tutorA1)).status, 404);
    assert.equal((await settingsOf(w.b1, w.ownerA)).status, 404);
    assert.equal((await settingsOf(w.a1, w.ownerB)).status, 404);
    assert.equal((await settingsOf(w.a1, null)).status, 401);
  });
});

describe('updating', () => {
  test('set overrides; unspecified keys are untouched; the effective view updates', async () => {
    const first = await patch(w.a1, w.ownerA, { timezone: 'Asia/Dubai', currency: 'aed' });
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.data.settings.overrides.currency, 'AED'); // normalized
    const second = await patch(w.a1, w.ownerA, { timeFormat: '24h' });
    const s = second.body.data.settings;
    assert.deepEqual(s.overrides, { ...NONE, timezone: 'Asia/Dubai', currency: 'AED', timeFormat: '24h' });
    assert.equal(s.effective.timezone, 'Asia/Dubai');
    assert.equal(s.sources.timezone, 'branch');
    assert.equal(s.sources.language, 'institute');
  });

  test('null clears an override and restores inheritance', async () => {
    await patch(w.a1, w.ownerA, { language: 'hi', timezone: 'UTC' });
    const res = await patch(w.a1, w.ownerA, { language: null });
    const s = res.body.data.settings;
    assert.equal(s.overrides.language, null);
    assert.equal(s.effective.language, 'en');
    assert.equal(s.sources.language, 'institute');
    assert.equal(s.overrides.timezone, 'UTC'); // untouched
  });

  test('changing the institute default flows to branches that inherit, not to those that override', async () => {
    await patch(w.a1, w.ownerA, { timezone: 'UTC' });
    await Institute.updateOne({ _id: w.A._id }, { $set: { 'settings.timezone': 'Asia/Dubai' } });
    assert.equal((await settingsOf(w.a1, w.ownerA)).body.data.settings.effective.timezone, 'UTC');
    assert.equal((await settingsOf(w.a2, w.ownerA)).body.data.settings.effective.timezone, 'Asia/Dubai');
  });

  test('settings are stored on the branch only (other branches and institutes are unaffected)', async () => {
    await patch(w.a1, w.ownerA, { currency: 'USD' });
    assert.equal((await Branch.findById(w.a2._id).byTenant(w.A._id)).settings.currency, null);
    assert.equal((await Branch.findById(w.b1._id).byTenant(w.B._id)).settings.currency, null);
    assert.equal((await Institute.findById(w.A._id)).settings.currency, 'INR');
  });

  test('validation rejects bad values with per-field messages', async () => {
    const bad = [
      [{ language: 'fr' }, 'language'],
      [{ language: 'EN' }, 'language'],
      [{ timezone: 'Mars/Phobos' }, 'timezone'],
      [{ timezone: '+05:30' }, 'timezone'],
      [{ timezone: '' }, 'timezone'],
      [{ currency: 'rupee' }, 'currency'],
      [{ currency: 'ZZZ' }, 'currency'],
      [{ currency: 'INRR' }, 'currency'],
      [{ dateFormat: 'D/M/Y' }, 'dateFormat'],
      [{ timeFormat: '25h' }, 'timeFormat'],
      [{ language: 5 }, 'language'],
      [{ timezone: { $ne: null } }, 'timezone'],
    ];
    for (const [body, field] of bad) {
      const res = await patch(w.a1, w.ownerA, body);
      assert.equal(res.status, 400, JSON.stringify(body));
      assert.ok(res.body.errors[field], `${field}: ${JSON.stringify(res.body)}`);
    }
    assert.deepEqual((await settingsOf(w.a1, w.ownerA)).body.data.settings.overrides, NONE);
  });

  test('unknown or protected keys and empty bodies are rejected', async () => {
    for (const body of [{}, { instituteId: String(w.B._id) }, { status: 'archived' }, { language: 'hi', role: 'x' }, { name: 'x' }]) {
      assert.equal((await patch(w.a1, w.ownerA, body)).status, 400, JSON.stringify(body));
    }
  });
});

describe('authorization', () => {
  test('branch admin edits their own branch’s settings, not another’s', async () => {
    assert.equal((await patch(w.a1, w.adminA1, { timezone: 'UTC' })).status, 200);
    assert.equal((await patch(w.a2, w.adminA1, { timezone: 'UTC' })).status, 404);
    assert.equal((await settingsOf(w.a2, w.ownerA)).body.data.settings.overrides.timezone, null);
  });

  test('tutor, student and parent cannot change settings; anonymous gets 401', async () => {
    for (const user of [w.tutorA1, w.studentA1, w.parentA1]) {
      assert.equal((await patch(w.a1, user, { timezone: 'UTC' })).status, 403, user.role);
    }
    assert.equal((await patch(w.a1, null, { timezone: 'UTC' })).status, 401);
    assert.equal((await settingsOf(w.a1, w.ownerA)).body.data.settings.overrides.timezone, null);
  });

  test('another institute’s admin cannot change them (404)', async () => {
    assert.equal((await patch(w.a1, w.ownerB, { timezone: 'UTC' })).status, 404);
    assert.equal((await patch(w.b1, w.ownerA, { timezone: 'UTC' })).status, 404);
    const sneaky = await patch(w.b1, w.ownerA, { timezone: 'UTC' }, { headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(sneaky.status, 404);
  });

  test('status gate: suspended → only institute admins; archived → nobody', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).unscoped();
    const blocked = await patch(w.a1, w.adminA1, { timezone: 'UTC' });
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'BRANCH_SUSPENDED');
    assert.equal((await patch(w.a1, w.ownerA, { timezone: 'UTC' })).status, 200);

    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).unscoped();
    const archived = await patch(w.a1, w.ownerA, { timezone: 'Asia/Dubai' });
    assert.equal(archived.status, 403);
    assert.equal(archived.body.code, 'BRANCH_ARCHIVED');
    // reading is always allowed
    assert.equal((await settingsOf(w.a1, w.ownerA)).status, 200);
  });

  test('platform admin changes settings only inside a named institute', async () => {
    assert.equal((await patch(w.b1, w.superAdmin, { timezone: 'UTC' })).status, 404);
    const ok = await patch(w.b1, w.superAdmin, { timezone: 'UTC' }, { headers: { 'X-Institute-Id': String(w.B._id) } });
    assert.equal(ok.status, 200);
  });
});
