// Module 08 / Sprint 09 — tenant isolation ("RLS") of the dashboards.
//
// MongoDB has no row-level security; the application's equivalent is the `tenantScope` plugin: a query without an explicit tenant
// (.byTenant(id)) or an explicit bypass (.unscoped(), skipTenantScope) THROWS. This file proves the dashboards use it correctly:
//
//   STATIC       the bypass exists only inside getPlatformDashboard (counts, behind `dashboard.platform`); every tenant id in the tenant
//                dashboards comes from the AccessContext; no dashboard file can write; the controller reads no body / header / param
//   DIFFERENTIAL changing ANOTHER tenant's data (branches, members, subscriptions, a brand-new institute) never changes what a tenant's
//                dashboards return — while changing the tenant's OWN data does (so the comparison can fail)

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { loadAccessContext } = src('authorization/accessContext');
const dashboard = src('services/dashboard.service');

const read = (rel) => fs.readFileSync(path.join(serverDir, 'src', rel), 'utf8');
const SERVICE = read('services/dashboard.service.js');

// ─── static ───────────────────────────────────────────────────────────────────
const platformStart = SERVICE.indexOf('const getPlatformDashboard = async');
const instituteStart = SERVICE.search(/^\/\/ ─── institute ─/m);
const PLATFORM = SERVICE.slice(platformStart, instituteStart);
const TENANT_CODE = SERVICE.slice(0, platformStart) + SERVICE.slice(instituteStart);

describe('static: where the tenant guard is bypassed', () => {
  test('the slices were found (a renamed marker must not turn this file into a no-op)', () => {
    assert.ok(platformStart > 0 && instituteStart > platformStart, `platform ${platformStart}, institute ${instituteStart}`);
    assert.ok(PLATFORM.length > 500 && TENANT_CODE.length > 2000);
  });

  test('.unscoped() and skipTenantScope appear ONLY inside getPlatformDashboard', () => {
    assert.ok(/\.unscoped\(\)/.test(PLATFORM) && /skipTenantScope/.test(PLATFORM), 'the platform dashboard is where the bypass lives');
    assert.ok(!/\.unscoped\(/.test(TENANT_CODE), 'the institute / branch dashboards must never bypass the tenant guard');
    assert.ok(!/skipTenantScope/.test(TENANT_CODE), 'the institute / branch dashboards must never skip the tenant scope');
  });

  test('getPlatformDashboard authorizes first — the bypass is unreachable without dashboard.platform', () => {
    const body = PLATFORM.slice(PLATFORM.indexOf('=> {') + 4);
    assert.match(body.trimStart(), /^assertCan\(access, PERMISSIONS\.DASHBOARD_PLATFORM\);/);
    assert.ok(body.indexOf('assertCan(') < body.search(/\.unscoped\(|skipTenantScope/), 'the permission check precedes the first bypass');
  });

  test('the platform dashboard reads counts only: every cross-tenant query is an aggregate / count, never a document read', () => {
    const crossTenant = [...PLATFORM.matchAll(/\b(\w+)\.(find|findOne|findById|distinct)\(/g)].map((m) => `${m[1]}.${m[2]}`);
    assert.deepEqual(crossTenant, ['Plan.find'], 'only the plan NAMES (platform-owned catalogue rows) are read as documents');
    assert.match(PLATFORM, /Plan\.find\(\{ _id: \{ \$in: [^}]+\} \}\)\.select\('code name'\)\.lean\(\)/, 'and only code + name of the plans in use');
  });

  test('every institute / branch entry point authorizes first', () => {
    for (const name of ['getInstituteDashboard', 'getBranchDashboard']) {
      const start = SERVICE.indexOf(`const ${name} = async`);
      assert.ok(start > 0, name);
      assert.match(SERVICE.slice(start).split('=> {')[1].trimStart(), /^assertCan\(access, PERMISSIONS\.DASHBOARD_(INSTITUTE|BRANCH)\);/, name);
    }
  });
});

describe('static: the tenant of every query comes from the AccessContext', () => {
  test('byTenant(...) is only ever given the caller\'s institute', () => {
    const args = [...TENANT_CODE.matchAll(/\.byTenant\(([^)]*)\)/g)].map((m) => m[1].trim());
    assert.ok(args.length >= 4, `found only ${args.length} byTenant calls — the scan is not looking at the right code`);
    for (const a of args) assert.ok(['access.instituteId', 'tenant'].includes(a), `byTenant(${a}) — the tenant must come from access.instituteId`);
  });

  test('the local `tenant` is the caller\'s institute and nothing else', () => {
    assert.match(SERVICE, /const tenant = access\.instituteId;/);
    assert.equal([...SERVICE.matchAll(/\btenant\s*=[^=]/g)].length, 1, '`tenant` is assigned exactly once');
  });

  test('aggregate tenant options use that same value', () => {
    const values = [...TENANT_CODE.matchAll(/tenantId:\s*([\w.]+)/g)].map((m) => m[1]);
    assert.ok(values.length >= 1);
    for (const v of values) assert.equal(v, 'tenant');
  });

  test('the institute document is read by the caller\'s institute id, and a supplied one is checked against it', () => {
    assert.match(SERVICE, /Institute\.findById\(access\.instituteId\)/);
    assert.ok((SERVICE.match(/String\(supplied\._id\) === String\(access\.instituteId\)/g) || []).length >= 2, 'both loaders compare a supplied institute with the caller\'s');
    assert.ok(!/Institute\.findById\((?!access\.instituteId)/.test(SERVICE), 'no institute is ever read by another id');
  });

  test('nothing in the service reads the request: no req, no body, no headers', () => {
    assert.ok(!/\breq\b|\.body\b|\.headers\b/.test(SERVICE.replace(/\/\/.*$/gm, '')));
  });
});

describe('static: dashboards are read-only and the controller trusts nothing', () => {
  const FILES = ['services/dashboard.service.js', 'services/dashboard.checklist.js', 'services/dashboard.activity.js', 'services/dashboard.routes.js', 'controllers/dashboard.controller.js', 'routes/dashboard.routes.js'];
  const WRITE = /\.(create|insertMany|insertOne|save|updateOne|updateMany|deleteOne|deleteMany|findOneAndUpdate|findByIdAndUpdate|findOneAndDelete|findByIdAndDelete|findOneAndReplace|bulkWrite|replaceOne|remove)\(/;

  test('no dashboard file contains a database write', () => {
    for (const rel of FILES) assert.ok(!WRITE.test(read(rel).replace(/\/\/.*$/gm, '')), `${rel} writes to the database`);
  });

  test('the controller reads only the branch query value, the cookie hint, and what resolveAccess attached', () => {
    const code = read('controllers/dashboard.controller.js').replace(/\/\/.*$/gm, '');
    const used = [...code.matchAll(/\breq\.(\w+(?:\.\w+)?)/g)].map((m) => m[1]).sort();
    assert.deepEqual([...new Set(used)], ['access', 'institute', 'query.branch']);
    assert.ok(!/req\.(body|headers|params|cookies)/.test(code));
  });

  test('the router drops the support header and authenticates before anything else', () => {
    const code = read('routes/dashboard.routes.js');
    assert.match(code, /delete req\.headers\['x-institute-id'\]/);
    assert.match(code, /router\.use\(ignoreInstituteHeader, protect, resolveAccess\);/);
  });
});

// ─── differential ─────────────────────────────────────────────────────────────
let w;
const accessFor = async () => ({
  ownerA: await loadAccessContext(w.ownerA, w.A._id),
  adminA1: await loadAccessContext(w.adminA1, w.A._id),
});
const strip = (dto) => JSON.parse(JSON.stringify(dto, (key, value) => (key === 'generatedAt' ? undefined : value)));
const snapshotOfA = async () => {
  const a = await accessFor();
  return {
    institute: strip(await dashboard.getInstituteDashboard(a.ownerA)),
    ownerBranch: strip(await dashboard.getBranchDashboard(a.ownerA, {})),
    adminBranch: strip(await dashboard.getBranchDashboard(a.adminA1, {})),
  };
};

describe('differential: another tenant\'s data never changes a tenant\'s dashboards', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(f.Plan, f.PlanEntitlement, f.Subscription, SubscriptionEvent, f.Branch);
  });
  after(db.disconnect);
  beforeEach(async () => {
    await db.clear();
    w = await build();
    const plan = await f.createPlan({ code: 'DIFF' }, { 'branches.max': 50, 'students.max': 500, 'tutors.max': 50, 'admins.max': 50 });
    await f.provisionSubscription(w.A._id, plan);
    await f.provisionSubscription(w.B._id, plan);
  });

  test('growing institute B (branches, members, a suspended branch) and adding institute C leaves A\'s three dashboards byte-identical', async () => {
    const before = await snapshotOfA();
    assert.ok(before.institute.branches.counts.total >= 3, 'the baseline is not empty');

    for (let i = 1; i <= 8; i += 1) await f.createBranch(w.B._id, { name: `B extra ${i}`, code: `X${i}`, slug: `b-extra-${i}` });
    await f.Branch.updateOne({ _id: w.b2._id }, { $set: { status: 'suspended' } }).unscoped();
    const bAdmin = await f.createUser(w.B._id, 'admin');
    await f.createMembership(bAdmin._id, w.B._id, 'BRANCH_ADMIN', [w.b1._id, w.b2._id]);
    const C = await f.createInstitute({ name: 'Institute C', slug: 'institute-c' });
    await f.createBranch(C._id, { name: 'C Main', code: 'MAIN', slug: 'c-main', isHeadOffice: true });
    const other = await f.createPlan({ code: 'OTHER' }, { 'branches.max': 1, 'students.max': 1, 'tutors.max': 1, 'admins.max': 1 });
    await f.provisionSubscription(C._id, other);

    assert.deepEqual(await snapshotOfA(), before);
  });

  test('control: changing A\'s OWN data does change A\'s dashboards (so the comparison above can fail)', async () => {
    const before = await snapshotOfA();
    await f.createBranch(w.A._id, { name: 'A Extra', code: 'EXTRA', slug: 'a-extra' });
    const after = await snapshotOfA();
    assert.equal(after.institute.branches.counts.total, before.institute.branches.counts.total + 1);
    assert.notDeepEqual(after.institute, before.institute);
  });

  test('control: the platform view DOES see every tenant (it is the one allowed to count across them)', async () => {
    const platform = (await dashboard.getPlatformDashboard(await loadAccessContext(w.superAdmin, w.P._id)));
    const before = platform.branches.total;
    await f.createBranch(w.B._id, { name: 'B more', code: 'MORE', slug: 'b-more' });
    assert.equal((await dashboard.getPlatformDashboard(await loadAccessContext(w.superAdmin, w.P._id))).branches.total, before + 1);
  });

  test('the branch dashboards never name a sibling branch, another tenant\'s branch or any other institute', async () => {
    const a = await accessFor();
    const owner = JSON.stringify(await dashboard.getBranchDashboard(a.ownerA, {}));
    const admin = JSON.stringify(await dashboard.getBranchDashboard(a.adminA1, {}));
    for (const text of [owner, admin]) {
      for (const secret of ['B Main', 'B East', 'Institute B', 'Platform', String(w.b1._id), String(w.B._id)]) assert.ok(!text.includes(secret), `leaked ${secret}`);
    }
    for (const sibling of ['A North', 'A South', String(w.a2._id), String(w.a3._id)]) assert.ok(!admin.includes(sibling), `a branch administrator saw ${sibling}`);
  });
});
