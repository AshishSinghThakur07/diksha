const records = require('../helpers/academicRecords');
// tests/unit/studentAnalytics.model.test.js
// Module 34 Sprint 02 — StudentAnalyticsSnapshot TTL Cache, Unique Scope & Tenant Isolation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src } = require('../helpers/server');

const StudentAnalyticsSnapshot = src('models/StudentAnalyticsSnapshot');


describe('Module 34 Sprint 02 — StudentAnalyticsSnapshot Cache Model', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(StudentAnalyticsSnapshot);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope, unique (instituteId, studentId, scopeKey), and TTL index', async () => {
    const { instituteId: instA, branchId: branchA } = await records.tenantRecords();
    const { _id: stuA } = await records.student(instA,branchA);

    await assert.rejects(() => StudentAnalyticsSnapshot.find({}), /TenantScopeError/i);

    const doc = await StudentAnalyticsSnapshot.create({
      instituteId: instA,
      studentId: stuA,
      scopeKey: 'official:all:all',
      payload: { averagePercentage: 82.5 },
      computedAt: new Date(),
      expiresAt: new Date(Date.now() + 300_000),
    });
    assert.ok(doc._id);

    await assert.rejects(
      () =>
        StudentAnalyticsSnapshot.create({
          instituteId: instA,
          studentId: stuA,
          scopeKey: 'official:all:all',
          payload: { averagePercentage: 90 },
          expiresAt: new Date(Date.now() + 300_000),
        }),
      /duplicate key/i
    );

    const indexes = await StudentAnalyticsSnapshot.collection.indexes();
    const ttlIdx = indexes.find((i) => i.name === 'idx_sanalytics_ttl');
    assert.ok(ttlIdx);
    assert.deepEqual(ttlIdx.key, { expiresAt: 1 });
    const { expireAnalyticsCache } = src('jobs/analyticsCacheExpiry');
    await expireAnalyticsCache(StudentAnalyticsSnapshot.db.pool);
    assert.ok(await StudentAnalyticsSnapshot.findById(doc._id).byTenant(instA));
    await StudentAnalyticsSnapshot.updateOne({ _id: doc._id }, {expiresAt: new Date(0)}).byTenant(instA);
    await expireAnalyticsCache(StudentAnalyticsSnapshot.db.pool);
    assert.equal(await StudentAnalyticsSnapshot.findById(doc._id).byTenant(instA), null);
  });
});
