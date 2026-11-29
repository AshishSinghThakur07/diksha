// tests/unit/batchAnalytics.model.test.js
// Unit tests for BatchAnalyticsSnapshot schema, indexes, tenant scope, and Module 35 RBAC matrix.

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const { src, serverRequire } = require('../helpers/server');

const mongoose = serverRequire('mongoose');
const BatchAnalyticsSnapshot = src('models/BatchAnalyticsSnapshot');
const { ROLES } = src('authorization/roles');
const {
  PERMISSIONS,
  BATCH_ANALYTICS,
  BATCH_ANALYTICS_PERMISSIONS,
  BATCH_ANALYTICS_STAFF_PERMISSIONS,
  roleHasPermission,
} = src('authorization/permissions');

const oid = () => new mongoose.Types.ObjectId();

describe('BatchAnalyticsSnapshot model & RBAC (Module 35 Sprint 2)', () => {
  test('schema enforces tenantScope and defines unique + TTL indexes', async () => {
    assert.ok(BatchAnalyticsSnapshot.schema.path('instituteId'));
    assert.ok(BatchAnalyticsSnapshot.schema.path('batchId'));
    assert.ok(BatchAnalyticsSnapshot.schema.path('scopeKey'));
    assert.ok(BatchAnalyticsSnapshot.schema.path('payload'));
    assert.ok(BatchAnalyticsSnapshot.schema.path('expiresAt'));
    assert.equal(typeof BatchAnalyticsSnapshot.schema.query.byTenant, 'function');

    const indexes = BatchAnalyticsSnapshot.schema.indexes();
    const uniqueIdx = indexes.find(([fields, opts]) => opts?.unique && fields.instituteId && fields.batchId && fields.scopeKey);
    const ttlIdx = indexes.find(([fields, opts]) => fields.expiresAt && opts?.expireAfterSeconds === 0);

    assert.ok(uniqueIdx, 'Expected unique compound index on (instituteId, batchId, scopeKey)');
    assert.ok(ttlIdx, 'Expected TTL index on expiresAt with expireAfterSeconds: 0');

    // tenantScope pre-find hook rejects unscoped queries immediately
    await assert.rejects(
      () => BatchAnalyticsSnapshot.find({ batchId: oid() }),
      /tenant|instituteId/i
    );
  });

  test('validates required snapshot fields synchronously', () => {
    const valid = new BatchAnalyticsSnapshot({
      instituteId: oid(),
      batchId: oid(),
      scopeKey: 'session=all|subject=all|period=30d',
      payload: { overview: { totalEnrolledStudents: 0 } },
      expiresAt: new Date(Date.now() + 300_000),
    });
    assert.equal(valid.validateSync(), undefined);

    const invalid = new BatchAnalyticsSnapshot({
      batchId: oid(),
      scopeKey: 'missing-tenant',
    });
    const err = invalid.validateSync();
    assert.ok(err);
    assert.ok(err.errors.instituteId);
    assert.ok(err.errors.payload);
    assert.ok(err.errors.expiresAt);
  });

  test('BATCH_ANALYTICS RBAC isolates platform summary to SUPER_ADMIN and denies STUDENT/PARENT', () => {
    assert.deepEqual([...BATCH_ANALYTICS_PERMISSIONS].sort(), [
      BATCH_ANALYTICS.BATCH_ANALYTICS_EXPORT,
      BATCH_ANALYTICS.BATCH_ANALYTICS_PLATFORM,
      BATCH_ANALYTICS.BATCH_ANALYTICS_READ,
    ]);
    assert.deepEqual([...BATCH_ANALYTICS_STAFF_PERMISSIONS].sort(), [
      BATCH_ANALYTICS.BATCH_ANALYTICS_EXPORT,
      BATCH_ANALYTICS.BATCH_ANALYTICS_READ,
    ]);

    for (const role of [ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR]) {
      assert.equal(roleHasPermission(role, PERMISSIONS.BATCH_ANALYTICS_READ), true);
      assert.equal(roleHasPermission(role, PERMISSIONS.BATCH_ANALYTICS_EXPORT), true);
      assert.equal(roleHasPermission(role, PERMISSIONS.BATCH_ANALYTICS_PLATFORM), false);
    }

    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.BATCH_ANALYTICS_PLATFORM), true);
    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.BATCH_ANALYTICS_READ), false);
    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, PERMISSIONS.BATCH_ANALYTICS_EXPORT), false);

    for (const role of [ROLES.STUDENT, ROLES.PARENT]) {
      for (const perm of BATCH_ANALYTICS_PERMISSIONS) {
        assert.equal(roleHasPermission(role, perm), false, `${role} must not hold ${perm}`);
      }
    }
  });
});
