// Module 06 / Sprint 09 — policy guards tested directly (not only through HTTP):
//   assertAllowed() turns an authorization decision into the right error;
//   authorize() (coarse role gate) fails closed.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { assertAllowed } = src('services/branch.policy');
const { authorize } = src('middleware/auth.middleware');
const { buildAccessContext } = src('authorization/accessContext');
const { PERMISSIONS } = src('authorization/permissions');
const { ROLES } = src('authorization/roles');

const oid = (n) => String(n).padStart(24, '0');
const INSTITUTE = oid(1);
const branch = (id, status = 'active', instituteId = INSTITUTE) => ({ _id: id, instituteId, status });
const ctx = (legacyRole, branchIds = []) =>
  buildAccessContext({
    user: { _id: oid(99), role: legacyRole },
    instituteId: INSTITUTE,
    memberships: branchIds.length ? [{ status: 'active', instituteId: INSTITUTE, role: { admin: 'BRANCH_ADMIN' }[legacyRole] || 'TUTOR', branchIds }] : [],
  });

const thrown = (fn) => {
  try {
    fn();
  } catch (err) {
    return err;
  }
  return null;
};

describe('assertAllowed()', () => {
  test('allowed decisions return silently', () => {
    assert.equal(thrown(() => assertAllowed(ctx('owner'), PERMISSIONS.BRANCH_UPDATE, branch(oid(11)))), null);
    assert.equal(thrown(() => assertAllowed(ctx('owner'), PERMISSIONS.BRANCH_CREATE)), null);
  });

  test('a branch outside the caller’s institute or branch scope is a 404, never a 403', () => {
    const foreign = thrown(() => assertAllowed(ctx('owner'), PERMISSIONS.BRANCH_READ, branch(oid(11), 'active', oid(2))));
    assert.equal(foreign.statusCode, 404);
    const sibling = thrown(() => assertAllowed(ctx('admin', [oid(11)]), PERMISSIONS.BRANCH_READ, branch(oid(12))));
    assert.equal(sibling.statusCode, 404);
    assert.equal(sibling.message, 'Branch not found.');
  });

  test('a role without the permission is a 403', () => {
    const err = thrown(() => assertAllowed(ctx('teacher', [oid(11)]), PERMISSIONS.BRANCH_UPDATE, branch(oid(11))));
    assert.equal(err.statusCode, 403);
    assert.equal(err.errorCode, 'FORBIDDEN');
    assert.equal(thrown(() => assertAllowed(ctx('admin', [oid(11)]), PERMISSIONS.BRANCH_ARCHIVE)).statusCode, 403);
  });

  test('status gates carry their own reason codes', () => {
    const suspended = thrown(() => assertAllowed(ctx('admin', [oid(11)]), PERMISSIONS.BRANCH_UPDATE, branch(oid(11), 'suspended')));
    assert.equal(suspended.statusCode, 403);
    assert.equal(suspended.errorCode, 'BRANCH_SUSPENDED');
    const archived = thrown(() => assertAllowed(ctx('owner'), PERMISSIONS.BRANCH_UPDATE, branch(oid(11), 'archived')));
    assert.equal(archived.statusCode, 403);
    assert.equal(archived.errorCode, 'BRANCH_ARCHIVED');
  });

  test('no caller at all is denied', () => {
    assert.equal(thrown(() => assertAllowed(null, PERMISSIONS.BRANCH_READ)).statusCode, 403);
  });
});

describe('authorize() — the coarse role gate fails closed', () => {
  const run = (mw, user) => {
    const out = { status: null, body: null, nextCalled: false };
    const res = {
      status(code) { out.status = code; return this; },
      json(body) { out.body = body; return this; },
    };
    mw({ user }, res, () => { out.nextCalled = true; });
    return out;
  };

  test('unauthenticated → 401, next() not called', () => {
    const r = run(authorize(ROLES.INSTITUTE_ADMIN), undefined);
    assert.equal(r.status, 401);
    assert.equal(r.nextCalled, false);
  });

  test('a role that is not listed → 403, next() not called', () => {
    for (const role of ['admin', 'teacher', 'student', 'parent']) {
      const r = run(authorize(ROLES.INSTITUTE_ADMIN, ROLES.SUPER_ADMIN), { role });
      assert.equal(r.status, 403, role);
      assert.equal(r.nextCalled, false, role);
    }
  });

  test('unknown / hostile roles are denied', () => {
    for (const role of [undefined, null, '', 'root', 'constructor', '__proto__', 'OWNER', {}, ['owner']]) {
      const r = run(authorize(ROLES.INSTITUTE_ADMIN), { role });
      assert.equal(r.status, 403, String(role));
      assert.equal(r.nextCalled, false, String(role));
    }
  });

  test('a listed role passes — legacy and canonical spellings both resolve', () => {
    assert.equal(run(authorize(ROLES.INSTITUTE_ADMIN), { role: 'owner' }).nextCalled, true);
    assert.equal(run(authorize(ROLES.INSTITUTE_ADMIN), { role: 'INSTITUTE_ADMIN' }).nextCalled, true);
    assert.equal(run(authorize(ROLES.SUPER_ADMIN, ROLES.INSTITUTE_ADMIN), { role: 'super_admin' }).nextCalled, true);
  });

  test('with no roles listed nobody passes', () => {
    assert.equal(run(authorize(), { role: 'owner' }).nextCalled, false);
  });
});
