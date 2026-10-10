// Module 07 / Sprint 07 — requireEntitlement / requireCapacity route middleware: what future modules chain after
// requirePermission. Exercised with a real database and plain req/res/next doubles.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Subscription, Plan, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const { requireEntitlement, requireCapacity } = src('middleware/subscription.middleware');
const clock = src('subscription/clock');

let w;
const NOW = new Date('2026-05-01T09:00:00.000Z');

before(async () => {
  await db.connect();
  await db.syncIndexes(Subscription, Plan);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
});
afterEach(() => clock.resetClock());

/** Run a middleware and report what it passed to next(): undefined = allowed, otherwise the error. */
const run = (middleware, req) =>
  new Promise((resolve) => {
    middleware(req, {}, (err) => resolve(err));
  });
const reqFor = (instituteId) => ({ access: { instituteId: String(instituteId) } });

describe('requireEntitlement', () => {
  test('lets the request through when the plan includes the feature', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'ai_assistant.enabled': true }));
    assert.equal(await run(requireEntitlement('ai_assistant.enabled'), reqFor(w.A._id)), undefined);
  });

  test('refuses with FEATURE_UNAVAILABLE when it does not', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'ai_assistant.enabled': false }));
    const err = await run(requireEntitlement('ai_assistant.enabled'), reqFor(w.A._id));
    assert.equal(err.statusCode, 403);
    assert.equal(err.errorCode, 'FEATURE_UNAVAILABLE');
  });

  test('refuses an institute with no subscription', async () => {
    const err = await run(requireEntitlement('ai_assistant.enabled'), reqFor(w.A._id));
    assert.equal(err.errorCode, 'SUBSCRIPTION_REQUIRED');
  });

  test('without an AccessContext (resolveAccess did not run) it is 401, never a pass-through', async () => {
    const err = await run(requireEntitlement('ai_assistant.enabled'), {});
    assert.equal(err.statusCode, 401);
  });

  test('takes the institute from the access context — a body, query or header cannot redirect it', async () => {
    await provisionSubscription(w.B._id, await createPlan({}, { 'ai_assistant.enabled': true }));
    const req = { ...reqFor(w.A._id), body: { instituteId: String(w.B._id) }, query: { instituteId: String(w.B._id) }, headers: { 'x-institute-id': String(w.B._id) } };
    const err = await run(requireEntitlement('ai_assistant.enabled'), req);
    assert.equal(err.errorCode, 'SUBSCRIPTION_REQUIRED'); // A has nothing, whatever the request claims about B
  });

  test('an unknown or mistyped key is a programmer error surfaced as an error, not an open door', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'ai_assistant.enabled': true }));
    const err = await run(requireEntitlement('branches.max'), reqFor(w.A._id));
    assert.ok(err instanceof TypeError);
  });
});

describe('requireCapacity', () => {
  test('lets the request through while there is room', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'branches.max': 4 }));
    assert.equal(await run(requireCapacity('branches.max'), reqFor(w.A._id)), undefined);
  });

  test('refuses with PLAN_LIMIT_REACHED at the limit', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'branches.max': 3 }));
    const err = await run(requireCapacity('branches.max'), reqFor(w.A._id));
    assert.equal(err.statusCode, 403);
    assert.equal(err.errorCode, 'PLAN_LIMIT_REACHED');
    assert.deepEqual(err.details, { key: 'branches.max', limit: 3, used: 3, requested: 1 });
  });

  test('a batch asks for several places at once', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'branches.max': 5 }));
    assert.equal(await run(requireCapacity('branches.max', 2), reqFor(w.A._id)), undefined);
    const err = await run(requireCapacity('branches.max', 3), reqFor(w.A._id));
    assert.equal(err.errorCode, 'PLAN_LIMIT_REACHED');
    assert.equal(err.details.requested, 3);
  });

  test('401 without an access context', async () => {
    assert.equal((await run(requireCapacity('branches.max'), {})).statusCode, 401);
  });

  test('an ended trial reports TRIAL_EXPIRED rather than a limit message', async () => {
    await provisionSubscription(w.A._id, await createPlan({}, { 'branches.max': 50 }), {
      status: 'trialing', trialStart: new Date('2026-04-01T00:00:00Z'), trialEnd: new Date('2026-04-15T00:00:00Z'), currentPeriodStart: null, currentPeriodEnd: null,
    });
    assert.equal((await run(requireCapacity('branches.max'), reqFor(w.A._id))).errorCode, 'TRIAL_EXPIRED');
  });
});
