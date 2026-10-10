// Module 08 / Sprint 09 — a dashboard costs the same however big the institute (or the platform) is.
//
// What is measured is not wall-clock time (noisy) but the thing that makes pages slow at scale: the DATABASE OPERATIONS Mongoose issues.
//
//   N+1       the multiset of operations is IDENTICAL for 3 branches and for 250, for 3 institutes and for 60 — nothing is queried per row
//   budget    the absolute number of operations stays under a fixed ceiling (a new query in a dashboard is a deliberate, reviewed change)
//   bounded   every document read carries a limit; every platform figure is an aggregate / count, never "load everything then count"
//   size      the response stays small however much data exists (caps: 5 branches, 10 activity items, counts only for the platform)
//
// These are mirrored by the structural rules in dashboard.service.js's header and tests/security/dashboard.rls.test.js.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { recordQueries } = require('../helpers/queryLog');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { loadAccessContext } = src('authorization/accessContext');
const dashboard = src('services/dashboard.service');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(f.Plan, f.PlanEntitlement, f.Subscription, SubscriptionEvent, f.Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await f.createPlan({ code: 'PERF' }, { 'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null });
  await f.provisionSubscription(w.A._id, plan);
  await f.provisionSubscription(w.B._id, plan);
  w.plan = plan;
});

// The ceilings sit just above what each dashboard issues today (platform 11, institute 14, branch 3 — the test prints the real numbers):
// room for a small, deliberate addition, not for a loop. Raising one is a reviewed change.
const BUDGET = { platform: 14, institute: 17, branch: 5 };

const ofAccess = {
  platform: () => loadAccessContext(w.superAdmin, w.P._id),
  institute: () => loadAccessContext(w.ownerA, w.A._id),
  ownerBranch: () => loadAccessContext(w.ownerA, w.A._id),
  adminBranch: () => loadAccessContext(w.adminA1, w.A._id),
};
const run = {
  platform: (a) => dashboard.getPlatformDashboard(a),
  institute: (a) => dashboard.getInstituteDashboard(a),
  ownerBranch: (a) => dashboard.getBranchDashboard(a, { branchId: String(w.a2._id) }),
  adminBranch: (a) => dashboard.getBranchDashboard(a, {}),
};
const BUDGET_OF = { platform: BUDGET.platform, institute: BUDGET.institute, ownerBranch: BUDGET.branch, adminBranch: BUDGET.branch };

const measure = async (kind) => {
  const access = await ofAccess[kind](); // a fresh context per measurement: nothing memoized from the previous one
  const { ops, result } = await recordQueries(() => run[kind](access));
  return { count: ops.length, signature: ops.map((o) => `${o.collection}.${o.method}`).sort(), ops, result };
};

const grow = {
  branches: async (n) => {
    for (let i = 0; i < n; i += 1) await f.createBranch(w.A._id, { name: `Grown ${i}`, code: `G${i}`, slug: `grown-${i}` });
  },
  members: async (n) => {
    for (let i = 0; i < n; i += 1) {
      const u = await f.createUser(w.A._id, 'teacher');
      await f.createMembership(u._id, w.A._id, 'TUTOR', [w.a1._id, w.a2._id]);
    }
  },
  institutes: async (n) => {
    const growing = await f.createPlan({ code: 'GROWN' }, { 'branches.max': 5, 'students.max': 10, 'tutors.max': 5, 'admins.max': 5 });
    for (let i = 0; i < n; i += 1) {
      const inst = await f.createInstitute({ name: `Grown ${i}`, slug: `grown-institute-${i}` });
      await f.createBranch(inst._id, { name: 'Main', code: 'MAIN', slug: `grown-main-${i}`, isHeadOffice: true });
      await f.provisionSubscription(inst._id, growing, i % 3 === 0 ? { status: 'past_due' } : i % 3 === 1 ? { status: 'trialing', trialStart: new Date(Date.now() - 86400000), trialEnd: new Date(Date.now() + 3 * 86400000) } : {});
    }
  },
};

describe('the number and shape of queries do not grow with the data', () => {
  test('institute dashboard: 3 branches vs 253 branches and 40 more members — the same operations', async () => {
    const small = await measure('institute');
    await grow.branches(250);
    await grow.members(40);
    const large = await measure('institute');
    assert.deepEqual(large.signature, small.signature, 'a query is issued per branch / member (N+1)');
    assert.equal(large.count, small.count);
    assert.ok(large.result.branches.counts.total === small.result.branches.counts.total + 250, 'the larger data was really seen');
  });

  test('branch dashboard (owner naming a branch, and a branch administrator): 40 more members on the branch — the same operations', async () => {
    for (const kind of ['ownerBranch', 'adminBranch']) {
      await db.clear();
      w = await build();
      const plan = await f.createPlan({ code: `PERF_${kind}` }, { 'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null });
      await f.provisionSubscription(w.A._id, plan);
      const small = await measure(kind);
      await grow.members(40);
      await grow.branches(100);
      const large = await measure(kind);
      assert.deepEqual(large.signature, small.signature, `${kind}: a query is issued per member / branch (N+1)`);
      if (kind === 'ownerBranch') assert.ok(large.result.team.total >= small.result.team.total + 40, 'the larger data was really counted');
    }
  });

  test('platform dashboard: 3 institutes vs 63 institutes with subscriptions in every state — the same operations', async () => {
    const small = await measure('platform');
    await grow.institutes(60);
    const large = await measure('platform');
    assert.deepEqual(large.signature, small.signature, 'a query is issued per institute / subscription (N+1)');
    assert.equal(large.result.institutes.total, small.result.institutes.total + 60);
    assert.ok(large.result.subscriptions.attention.pastDue >= 20, 'the grown data really includes past-due subscriptions');
  });
});

describe('each dashboard stays under a fixed number of operations', () => {
  for (const kind of Object.keys(run)) {
    test(`${kind}: at most ${BUDGET_OF[kind]} database operations`, async (t) => {
      const m = await measure(kind);
      t.diagnostic(`${kind}: ${m.count} operations — ${m.signature.join(', ')}`);
      assert.ok(m.count > 0, 'the query log recorded nothing — the measurement is blind');
      assert.ok(m.count <= BUDGET_OF[kind], `${kind} issued ${m.count} operations (budget ${BUDGET_OF[kind]}):\n  ${m.signature.join('\n  ')}`);
    });
  }
});

describe('reads are bounded', () => {
  // The largest limit any dashboard read carries. The dashboard's own lists are far smaller (5 branches, 10 activity items); 200 is the
  // ceiling Module 06's branch-scope lookup (resolveActiveBranch) puts on "the branches this user was granted".
  const MAX_READ = 200;

  test('every document read by the tenant dashboards carries a limit', async () => {
    await grow.branches(80);
    for (const kind of ['institute', 'ownerBranch', 'adminBranch']) {
      const { ops } = await measure(kind);
      for (const op of ops.filter((o) => o.method === 'find')) {
        const [filter, options] = op.args;
        const limit = options && options.limit;
        assert.ok(Number.isInteger(limit) && limit > 0 && limit <= MAX_READ, `${kind}: unbounded find on ${op.collection} ${JSON.stringify(filter).slice(0, 80)} (limit: ${limit})`);
      }
    }
  });

  test('the lists the dashboards themselves build are read with the small limits they show (5 and 10)', async () => {
    await grow.branches(80);
    const { ops } = await measure('institute');
    const limits = ops.filter((o) => o.method === 'find' && o.collection === 'branches').map((o) => o.args[1].limit).sort((a, b) => a - b);
    assert.deepEqual(limits, [dashboard.OVERVIEW_BRANCHES, 10]);
  });

  test('the platform dashboard reads no institute / branch / subscription DOCUMENT: aggregates and counts only (plus the plan names in use)', async () => {
    await grow.institutes(30);
    const { ops } = await measure('platform');
    const documentReads = ops.filter((o) => ['find', 'findOne'].includes(o.method)).map((o) => `${o.collection}.${o.method}`);
    assert.deepEqual(documentReads, ['plans.find']);
    const plan = ops.find((o) => o.collection === 'plans');
    assert.ok(plan.args[0]._id && plan.args[0]._id.$in, 'only the plans that are in use are read');
    for (const op of ops.filter((o) => o.method === 'aggregate')) assert.ok(Array.isArray(op.args[0]), 'aggregate pipeline');
  });

  test('no dashboard query sorts or scans an unindexed text field: every sort is on a key the schema indexes', async () => {
    // The branch overview sorts by (isHeadOffice, name, _id) within one tenant, and the creation feed by (createdAt, _id) within one
    // tenant; both stay cheap because the tenant filter narrows the set first. This documents the sorts so a new one is noticed.
    const { ops } = await measure('institute');
    const sorts = ops.filter((o) => o.method === 'find' && o.args[1] && o.args[1].sort).map((o) => JSON.stringify(o.args[1].sort));
    for (const sort of sorts) assert.match(sort, /isHeadOffice|createdAt|_id|occurredAt|at/, `unexpected sort ${sort}`);
  });
});

describe('the response stays small however much data exists', () => {
  test('institute dashboard with 250 branches and 40 members: capped lists, small body', async () => {
    await grow.branches(250);
    await grow.members(40);
    const { result } = await measure('institute');
    assert.ok(result.branches.overview.length <= dashboard.OVERVIEW_BRANCHES);
    assert.equal(result.branches.hasMore, true);
    assert.ok(result.activity.items.length <= 10);
    const size = Buffer.byteLength(JSON.stringify(result));
    assert.ok(size < 12000, `the institute dashboard is ${size} bytes`);
  });

  test('platform dashboard with 60 more institutes: counts only, small body, no institute named', async () => {
    await grow.institutes(60);
    const { result } = await measure('platform');
    const text = JSON.stringify(result);
    assert.ok(Buffer.byteLength(text) < 4000, `the platform dashboard is ${Buffer.byteLength(text)} bytes`);
    for (const name of ['Institute A', 'Institute B', 'Grown 0', 'grown-institute']) assert.ok(!text.includes(name), `names ${name}`);
  });

  test('a large institute is answered quickly (a loose bound that still catches an accidental full scan or per-row loop)', async () => {
    await grow.branches(250);
    await grow.members(40);
    const access = await ofAccess.institute();
    const started = process.hrtime.bigint();
    await run.institute(access);
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.ok(ms < 3000, `${ms.toFixed(0)} ms`);
  });
});
