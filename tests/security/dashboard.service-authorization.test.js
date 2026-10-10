// Module 08 / Sprint 09 — defence in depth: the ROUTE gate and the SERVICE check each refuse on their own.
//
// The HTTP matrix (dashboard.authorization-matrix) proves a caller without a permission is refused — but with two independent gates in
// front of the data, removing ONE of them is invisible over HTTP. These tests call each layer directly:
//
//   • requirePermission(...)         the route-level gate, with a fake request
//   • every dashboard service        called with an AccessContext of a role that lacks the permission → 403 BEFORE any query is issued
//   • malformed / forged contexts    refused by default (deny-by-default), never a crash
//
// so a missing check in either layer is caught even while the other still covers for it.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { recordQueries } = require('../helpers/queryLog');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, Branch, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { loadAccessContext } = src('authorization/accessContext');
const { ROLES } = src('authorization/roles');
const { requirePermission } = src('middleware/access.middleware');
const dashboard = src('services/dashboard.service');

let w;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await createPlan({ code: 'SVC' }, { 'branches.max': 5, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  access = {
    superAdmin: await loadAccessContext(w.superAdmin, w.P._id),
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id),
    adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
    tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
    studentA1: await loadAccessContext(w.studentA1, w.A._id),
    parentA1: await loadAccessContext(w.parentA1, w.A._id),
  };
});

const ACTORS = ['superAdmin', 'ownerA', 'adminA1', 'adminNoBranch', 'tutorA1', 'studentA1', 'parentA1'];
const CANONICAL = {
  superAdmin: ROLES.SUPER_ADMIN,
  ownerA: ROLES.INSTITUTE_ADMIN,
  adminA1: ROLES.BRANCH_ADMIN,
  adminNoBranch: ROLES.BRANCH_ADMIN,
  tutorA1: ROLES.TUTOR,
  studentA1: ROLES.STUDENT,
  parentA1: ROLES.PARENT,
};

// who holds each permission — written from ACCESS_MATRIX.md
const HOLDERS = {
  'dashboard.platform': ['superAdmin'],
  'dashboard.institute': ['ownerA'],
  'dashboard.branch': ['ownerA', 'adminA1', 'adminNoBranch'],
};
const SERVICES = {
  'dashboard.platform': ['getPlatformDashboard', (a) => dashboard.getPlatformDashboard(a)],
  'dashboard.institute': ['getInstituteDashboard', (a) => dashboard.getInstituteDashboard(a)],
  'dashboard.branch': ['getBranchDashboard', (a) => dashboard.getBranchDashboard(a, {})],
};

describe('the route gate: requirePermission', () => {
  for (const [permission, holders] of Object.entries(HOLDERS)) {
    test(`${permission}: exactly ${holders.join(', ')} pass`, () => {
      for (const actor of ACTORS) {
        let outcome;
        requirePermission(permission)({ access: { role: CANONICAL[actor] } }, {}, (err) => {
          outcome = err;
        });
        if (holders.includes(actor)) assert.equal(outcome, undefined, `${actor} should pass`);
        else assert.ok(outcome && outcome.statusCode === 403, `${actor} should be refused`);
      }
    });
  }

  test('without an access context it is 401; a permission nobody holds refuses everyone', () => {
    let outcome;
    requirePermission('dashboard.platform')({}, {}, (err) => {
      outcome = err;
    });
    assert.equal(outcome.statusCode, 401);
    for (const actor of ACTORS) {
      requirePermission('dashboard.everything')({ access: { role: CANONICAL[actor] } }, {}, (err) => {
        outcome = err;
      });
      assert.equal(outcome.statusCode, 403, actor);
    }
  });
});

describe('the service layer: each dashboard service authorizes by itself, before reading anything', () => {
  for (const [permission, holders] of Object.entries(HOLDERS)) {
    const [name, call] = SERVICES[permission];

    test(`${name} (${permission}): exactly ${holders.join(', ')} are served; everyone else is a 403 with ZERO queries`, async () => {
      for (const actor of ACTORS) {
        if (holders.includes(actor)) {
          await assert.doesNotReject(() => call(access[actor]), `${actor} should be served`);
        } else {
          const { ops } = await recordQueries(() => assert.rejects(() => call(access[actor]), (e) => e.statusCode === 403, `${actor} should be refused`));
          assert.deepEqual(ops, [], `${actor}: a refused ${name} must not read the database (${ops.map((o) => `${o.collection}.${o.method}`).join(', ')})`);
        }
      }
    });
  }

  test('control: the query log really records — a served dashboard shows its queries, so "zero queries" above can fail', async () => {
    for (const permission of Object.keys(HOLDERS)) {
      const [name, call] = SERVICES[permission];
      const actor = HOLDERS[permission][0];
      const { ops } = await recordQueries(() => call(access[actor]));
      assert.ok(ops.length > 0, `${name} for ${actor} issued no recorded query — the logger is blind`);
    }
  });

  test('the table covers every dashboard service the module exports', () => {
    const exported = Object.keys(dashboard).filter((k) => /^get[A-Z]\w*Dashboard$/.test(k)).sort();
    assert.deepEqual(exported, Object.values(SERVICES).map(([n]) => n).sort());
  });
});

describe('deny by default: a context that is missing, partial or forged-looking is refused, never a crash', () => {
  const NASTY = [
    ['null', null],
    ['undefined', undefined],
    ['an empty object', {}],
    ['no role', { userId: 'x', instituteId: 'y' }],
    ['a legacy lower-case role', { role: 'super_admin' }],
    ['a padded role', { role: 'SUPER_ADMIN ' }],
    ['a role that only looks canonical', { role: 'super-admin' }],
    ['an array of roles', { role: ['SUPER_ADMIN'] }],
    ['an object posing as a role', { role: { toString: () => 'SUPER_ADMIN' } }],
    ['a prototype key as a role', { role: '__proto__' }],
    ['"constructor" as a role', { role: 'constructor' }],
    ['a tutor claiming the platform flag', { role: ROLES.TUTOR, isPlatformAdmin: true, isInstituteWide: true }],
    ['a student claiming institute-wide scope', { role: ROLES.STUDENT, isInstituteWide: true }],
  ];

  for (const [label, forged] of NASTY) {
    test(`${label}: every dashboard service refuses it (403) without touching the database`, async () => {
      for (const [permission] of Object.entries(HOLDERS)) {
        const [name, call] = SERVICES[permission];
        const { ops } = await recordQueries(() => assert.rejects(() => call(forged), (e) => e.statusCode === 403, `${name} accepted ${label}`));
        assert.deepEqual(ops, [], `${name} read the database for ${label}`);
      }
    });
  }

  test('the resolver never throws on garbage either: it answers "no dashboard"', () => {
    for (const [, forged] of [...NASTY, ['a string', 'SUPER_ADMIN'], ['a number', 5], ['an array', []]]) {
      const r = dashboard.resolveDashboard(forged);
      assert.equal(r.dashboard, null);
      assert.equal(r.path, null);
    }
  });
});
