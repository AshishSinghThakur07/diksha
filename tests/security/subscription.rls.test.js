// Module 07 / Sprint 09 — database-level tenant isolation ("RLS") for the subscription domain.
//
// MongoDB has no row-level security, so isolation is a property of the MODELS (utils/schema/tenantScope.js): a query or
// aggregation on `subscriptions` / `subscription_events` that does not name its tenant THROWS, and a client-supplied filter can
// never widen the scope. These tests attack that layer directly (below the HTTP API), then pin down by static inspection WHERE
// the explicit bypass (`.unscoped()`) and the global collections (`plans`, `plan_entitlements`) may be touched.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Plan, PlanEntitlement, Subscription, createPlan, createInstitute, provisionSubscription } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const SubscriptionEvent = src('models/SubscriptionEvent');
const { TenantScopeError } = src('utils/schema/tenantScope');
const { AppendOnlyError } = src('utils/schema/appendOnly');
const gating = src('subscription/gating');
const { recordEvent } = src('subscription/events');

let w;
let plan;
let subA;
let subB;
let evA;
let evB;

before(async () => {
  await db.connect();
  await db.syncIndexes(Plan, PlanEntitlement, Subscription, SubscriptionEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  plan = await createPlan({ code: 'GROWTH' }, { 'branches.max': 5 });
  subA = await provisionSubscription(w.A._id, plan);
  subB = await provisionSubscription(w.B._id, plan);
  evA = await recordEvent({ instituteId: w.A._id, subscriptionId: subA._id, type: 'SUBSCRIPTION_ACTIVATED', toStatus: 'active', toPlanId: plan._id, reason: 'A-ONLY' });
  evB = await recordEvent({ instituteId: w.B._id, subscriptionId: subB._id, type: 'SUBSCRIPTION_ACTIVATED', toStatus: 'active', toPlanId: plan._id, reason: 'B-ONLY' });
});

const MODELS = () => [
  ['Subscription', Subscription, { A: subA, B: subB }],
  ['SubscriptionEvent', SubscriptionEvent, { A: evA, B: evB }],
];

describe('a query that does not name its tenant is refused', () => {
  const OPERATIONS = {
    find: (M) => M.find({}),
    findOne: (M) => M.findOne({}),
    countDocuments: (M) => M.countDocuments({}),
    distinct: (M) => M.distinct('instituteId'),
    findOneAndUpdate: (M) => M.findOneAndUpdate({}, { $set: { reason: 'x' } }),
    findOneAndDelete: (M) => M.findOneAndDelete({}),
    updateOne: (M) => M.updateOne({}, { $set: { reason: 'x' } }),
    updateMany: (M) => M.updateMany({}, { $set: { reason: 'x' } }),
    deleteOne: (M) => M.deleteOne({}),
    deleteMany: (M) => M.deleteMany({}),
    replaceOne: (M) => M.replaceOne({}, {}),
    aggregate: (M) => M.aggregate([{ $match: {} }]),
    estimatedDocumentCount: (M) => M.estimatedDocumentCount(),
  };

  for (const [modelName, Model] of MODELS()) {
    for (const [op, run] of Object.entries(OPERATIONS)) {
      test(`${modelName}.${op} without a tenant throws`, async () => {
        await assert.rejects(async () => run(Model), (err) => {
          // The guard may throw while the query is built or when it runs; either way it must be the tenant guard
          // (for the append-only collection a write is refused for its own reason, which is also a refusal)
          assert.ok(err instanceof TenantScopeError || err instanceof AppendOnlyError, `${err.name}: ${err.message}`);
          return true;
        });
      });
    }
  }

  test('an invalid tenant is as bad as none: junk, another type, an operator object', async () => {
    for (const bad of [undefined, null, '', 'nope', '123', 42, {}, { $ne: null }, ['a'], '0'.repeat(23), 'z'.repeat(24)]) {
      await assert.rejects(async () => Subscription.find({}).byTenant(bad), TenantScopeError, JSON.stringify(bad));
    }
  });
});

describe('a scoped query sees only its own tenant, whatever the filter says', () => {
  test('naming the other tenant\'s id, institute or document cannot widen the scope', async () => {
    const mine = await Subscription.find({}).byTenant(w.A._id).lean();
    assert.deepEqual(mine.map((s) => String(s._id)), [String(subA._id)]);

    const attempts = [
      { instituteId: w.B._id },
      { _id: subB._id },
      { $or: [{ instituteId: w.A._id }, { instituteId: w.B._id }] },
      { $or: [{}, { instituteId: w.B._id }] },
      { instituteId: { $in: [w.A._id, w.B._id] } },
      { instituteId: { $ne: w.A._id } },
      { instituteId: { $exists: true } },
      { $nor: [{ instituteId: w.A._id }] },
      { $and: [{ instituteId: w.B._id }] },
      { planId: plan._id },
    ];
    for (const filter of attempts) {
      const rows = await Subscription.find(filter).byTenant(w.A._id).lean();
      assert.ok(rows.every((r) => String(r.instituteId) === String(w.A._id)), JSON.stringify(filter));
    }
    for (const filter of [{ instituteId: w.B._id }, { _id: subB._id }, { _id: evB._id }]) {
      assert.equal(await Subscription.findOne(filter).byTenant(w.A._id), null, JSON.stringify(filter));
    }
    assert.equal(await SubscriptionEvent.findOne({ _id: evB._id }).byTenant(w.A._id), null);
    assert.equal(await Subscription.countDocuments({ instituteId: w.B._id }).byTenant(w.A._id), 0);
    assert.deepEqual((await Subscription.distinct('instituteId', {}).byTenant(w.A._id)).map(String), [String(w.A._id)]);
  });

  test('the tenant can be given as an ObjectId or its string — and nothing else is accepted', async () => {
    assert.equal((await Subscription.find({}).byTenant(String(w.A._id))).length, 1);
    assert.equal((await Subscription.find({}).byTenant(w.A._id)).length, 1);
    assert.equal((await SubscriptionEvent.find({}).byTenant(w.B._id).lean())[0].reason, 'B-ONLY');
  });

  test('aggregation is scoped before any stage can see another tenant (including $lookup pipelines)', async () => {
    const rows = await Subscription.aggregate([
      { $sort: { createdAt: -1 } },
      { $lookup: { from: 'subscription_events', localField: '_id', foreignField: 'subscriptionId', as: 'events' } },
    ]).option({ tenantId: w.A._id });
    assert.equal(rows.length, 1);
    assert.equal(String(rows[0].instituteId), String(w.A._id));
    // the joined collection is a global lookup keyed by THIS tenant's subscription, so it cannot surface B's events
    assert.deepEqual(rows[0].events.map((e) => e.reason), ['A-ONLY']);

    // a hostile first stage cannot undo the scope: it is prepended
    const sneaky = await Subscription.aggregate([{ $match: { instituteId: w.B._id } }]).option({ tenantId: w.A._id });
    assert.deepEqual(sneaky, []);
    await assert.rejects(Subscription.aggregate([{ $unionWith: { coll: 'subscriptions' } }]).option({ tenantId: w.A._id }).exec(), /union is unsupported/);
  });
});

describe('writes cannot cross tenants', () => {
  test('update and delete scoped to B never touch A', async () => {
    const touched = await Subscription.updateMany({}, { $set: { cancelAtPeriodEnd: true, cancelledAt: new Date() } }).byTenant(w.B._id);
    assert.equal(touched.modifiedCount, 1);
    assert.equal((await Subscription.findById(subA._id).byTenant(w.A._id).lean()).cancelAtPeriodEnd, false);
    assert.equal((await Subscription.updateOne({ _id: subA._id }, { $set: { status: 'paused', pausedAt: new Date() } }).byTenant(w.B._id)).matchedCount, 0);
    await assert.rejects(Subscription.deleteMany({}).byTenant(w.B._id).exec(), {code:'23503'});
    assert.equal(await Subscription.countDocuments({}).byTenant(w.A._id), 1);
    assert.equal((await Subscription.deleteOne({ _id: subA._id }).byTenant(w.B._id)).deletedCount, 0);
  });

  test('instituteId is immutable: an update or a save cannot move a subscription to another tenant', async () => {
    await Subscription.findOneAndUpdate({ _id: subA._id }, { $set: { instituteId: w.B._id } }).byTenant(w.A._id);
    await Subscription.updateOne({ _id: subA._id }, { instituteId: w.B._id }).byTenant(w.A._id);
    const doc = await Subscription.findById(subA._id).byTenant(w.A._id);
    doc.instituteId = w.B._id;
    await doc.save().catch(() => {});
    assert.equal(String((await Subscription.findById(subA._id).byTenant(w.A._id).lean()).instituteId), String(w.A._id));
    assert.equal(await Subscription.countDocuments({}).byTenant(w.B._id), 1);
  });

  test('the history is append-only even inside one tenant', async () => {
    const e = await SubscriptionEvent.findById(evA._id).byTenant(w.A._id);
    await assert.rejects(async () => SubscriptionEvent.updateOne({ _id: evA._id }, { reason: 'x' }).byTenant(w.A._id), AppendOnlyError);
    await assert.rejects(async () => SubscriptionEvent.deleteOne({ _id: evA._id }).byTenant(w.A._id), AppendOnlyError);
    await assert.rejects(async () => SubscriptionEvent.deleteMany({}).byTenant(w.A._id), AppendOnlyError);
    e.reason = 'rewritten';
    await assert.rejects(() => e.save(), AppendOnlyError);
    assert.equal((await SubscriptionEvent.findById(evA._id).byTenant(w.A._id).lean()).reason, 'A-ONLY');
  });
});

describe('feature gating resolves the right tenant', () => {
  test('the newest subscription of ANOTHER tenant never becomes this tenant\'s context', async () => {
    const richer = await createPlan({ code: 'RICH' }, { 'branches.max': null, 'ai_assistant.enabled': true });
    await provisionSubscription(w.P._id, richer); // created last, on a better plan
    const a = await gating.loadSubscriptionContext(w.A._id);
    const b = await gating.loadSubscriptionContext(w.B._id);
    assert.equal(a.plan.code, 'GROWTH');
    assert.equal(b.plan.code, 'GROWTH');
    assert.equal(gating.hasEntitlement(a, 'ai_assistant.enabled'), false);
    assert.equal(String(a.subscription.instituteId), String(w.A._id));
    const p = await gating.loadSubscriptionContext(w.P._id);
    assert.equal(p.plan.code, 'RICH');
  });

  test('an institute without a subscription gets nothing, however many others have one', async () => {
    const lonely = await createInstitute();
    const ctx = await gating.loadSubscriptionContext(lonely._id);
    assert.equal(ctx.active, false);
    assert.equal(ctx.subscription, null);
  });

  test('every event carries the same tenant as the subscription it belongs to', async () => {
    const orphan = await SubscriptionEvent.find({}).byTenant(w.A._id).lean();
    for (const e of orphan) assert.equal(String((await Subscription.findById(e.subscriptionId).byTenant(w.A._id).lean()).instituteId), String(e.instituteId));
    // …and asking for A's subscription through B finds nothing: there is no path from B to A's rows
    assert.equal(await Subscription.findById(subA._id).byTenant(w.B._id), null);
  });
});

describe('where the guard may be bypassed or the model is global (static inspection)', () => {
  const walk = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []));
  const SRC = path.join(serverDir, 'src');
  const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f).replace(/\\/g, '/'), text: fs.readFileSync(f, 'utf8') }));
  const lines = (matcher) => files.flatMap((f) => f.text.split('\n').map((line, i) => ({ rel: f.rel, line, n: i + 1 })).filter(({ line }) => matcher(line)));

  test('.unscoped() on subscription data exists only in documented platform paths', () => {
    const uses = lines((l) => l.includes('.unscoped()') || l.includes('skipTenantScope'));
    // Platform dashboard (Module 08) & anonymized platform batch summary (Module 35) are the other deliberate platform-only readers.
    // Runtime scheduler sweeps read only due work. Candidate writes use the row's tenant.
    const outside = uses.filter((u) => ![
      'services/subscription.service.js',
      'services/plan.service.js',
      'services/dashboard.service.js',
      'services/analytics/batchOverviewAnalytics.service.js',
      'jobs/announcementScheduler.js',
      'jobs/assessmentScheduler.js',
      'jobs/assignmentScheduler.js',
      'jobs/attemptExpiryScheduler.js',
      'jobs/evaluationScheduler.js',
      'jobs/studyMaterialScheduler.js',
      'utils/schema/tenantScope.js',
    ].includes(u.rel));
    assert.deepEqual(outside.map((u) => `${u.rel}:${u.n}`), [], 'a new unscoped call needs a documented reason and an entry here');
    const batchPlatService = files.find((f) => f.rel === 'services/analytics/batchOverviewAnalytics.service.js').text;
    const platFn = batchPlatService.slice(batchPlatService.indexOf('const getPlatformBatchAnalyticsSummary = async'));
    assert.ok(platFn.includes('requirePlatformBatchAnalyticsAccess(access)'));
    assert.equal(uses.filter((u) => u.rel === 'services/analytics/batchOverviewAnalytics.service.js').length, 2);
    // the plan service only asks "is this plan in use?" (a count / distinct of plan ids) and only for platform callers
    const planUses = uses.filter((u) => u.rel === 'services/plan.service.js');
    assert.equal(planUses.length, 2);
    for (const u of planUses) assert.match(u.line, /Subscription\.(exists|distinct)\(/, u.line);
    const planService = files.find((f) => f.rel === 'services/plan.service.js').text;
    assert.match(planService.slice(planService.indexOf('if (isPlatform(access) && plans.length > 0)')).slice(0, 200), /Subscription.distinct/);
    // inside the service each use sits in a function that first asserts the platform permission
    const service = files.find((f) => f.rel === 'services/subscription.service.js').text;
    for (const fn of ['reconcileSubscriptions', 'listSubscriptions', 'listUnsubscribedInstitutes']) {
      const body = service.slice(service.indexOf(`const ${fn} = async`));
      const head = body.slice(0, body.indexOf('\n};') + 3);
      if (fn === 'reconcileSubscriptions') {
        assert.ok(head.includes('.unscoped()'), fn);
      } else {
        assert.ok(/assertCan\(access, PERMISSIONS\.SUBSCRIPTION_MANAGE\)/.test(head), `${fn} must require subscription.manage before reading across tenants`);
      }
    }
  });

  test('the cross-tenant reconcile job is not reachable from any route, controller or middleware', () => {
    for (const f of files.filter((x) => /^(routes|controllers|middleware)\//.test(x.rel))) {
      assert.ok(!/reconcileSubscriptions/.test(f.text), `${f.rel} exposes the reconcile job`);
    }
  });

  test('raw collection access (which bypasses every guard) is not used by the application', () => {
    const viaConnection = lines((l) => /connection[.](collection|db)[^A-Za-z]/.test(l) && !l.trim().startsWith('//') && !l.trim().startsWith('*'));
    assert.deepEqual(viaConnection.map((u) => `${u.rel}:${u.n}`), [], 'use the model with an explicit .byTenant() / .unscoped()');
    const raw = lines((l) => /\.collection\.(find|update|delete|insert|aggregate|bulkWrite|replace|count)/.test(l) && !l.trim().startsWith('//') && !l.trim().startsWith('*'));
    assert.deepEqual(raw.map((u) => `${u.rel}:${u.n}`), []);
  });

  test('global collections (plans, plan_entitlements) are written only by the plan service and the entitlement writer', () => {
    const writes = lines((l) => /\b(Plan|PlanEntitlement)\.(create|insertMany|update|updateOne|updateMany|findOneAndUpdate|findByIdAndUpdate|deleteOne|deleteMany|bulkWrite|replaceOne|findOneAndDelete)\b/.test(l));
    const outside = writes.filter((u) => !u.rel.startsWith('models/') && !['services/plan.service.js', 'subscription/entitlements.js'].includes(u.rel));
    assert.deepEqual(outside.map((u) => `${u.rel}:${u.n}`), []);

    // …and both are reachable only behind plan.manage
    const planService = files.find((f) => f.rel === 'services/plan.service.js').text;
    for (const fn of ['createPlan', 'updatePlan', 'setPlanEntitlements', 'changePlanStatus']) {
      const head = planService.slice(planService.indexOf(`const ${fn} = async`)).slice(0, 220);
      assert.ok(/assertCan\(access, PERMISSIONS\.PLAN_MANAGE\)/.test(head), `${fn} must start with the plan.manage check`);
    }
    const entitlementsUsers = lines((l) => /replacePlanEntitlements\(/.test(l) && !l.includes('const replacePlanEntitlements'));
    assert.deepEqual([...new Set(entitlementsUsers.map((u) => u.rel))].sort(), ['services/plan.service.js']);
  });

  test('the plan and subscription controllers / routes / middleware reach data only through a service', () => {
    const module07 = files.filter((f) => /^(routes|controllers)\/(plan|subscription)/.test(f.rel) || f.rel === 'middleware/subscription.middleware.js');
    assert.ok(module07.length >= 5, module07.map((f) => f.rel).join());
    const offenders = module07.filter((f) => /require\('\.\.\/models\//.test(f.text));
    assert.deepEqual(offenders.map((f) => f.rel), []);
  });

  test('every tenant-owned subscription model carries the tenant guard', () => {
    for (const rel of ['models/Subscription.js', 'models/SubscriptionEvent.js']) {
      const text = files.find((f) => f.rel === rel).text;
      assert.match(text, /\.plugin\(tenantScope\)/, rel);
    }
    assert.match(files.find((f) => f.rel === 'models/SubscriptionEvent.js').text, /\.plugin\(appendOnly\)/);
    // the global ones are deliberately NOT tenant scoped, and say so
    for (const rel of ['models/Plan.js', 'models/PlanEntitlement.js']) {
      assert.doesNotMatch(files.find((f) => f.rel === rel).text, /plugin\(tenantScope\)/, rel);
    }
  });
});
