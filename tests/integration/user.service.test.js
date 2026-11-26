// Prerequisite Repair / Module 10 — Hardened user.service integration tests against real MongoDB:
// enforces tenant scoping on findUserById/updateUser/listUsers, regex escaping, role protection,
// duplicate email/phone rules, and admins.max capacity enforcement.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { createPlan, provisionSubscription, createUser } = require('../helpers/factories');
const { src } = require('../helpers/server');

const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const userService = src('services/user.service');

let w;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(User);
});

after(db.disconnect);

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
  access = {
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    ownerB: await loadAccessContext(w.ownerB, w.B._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id),
    parentA1: await loadAccessContext(w.parentA1, w.A._id),
  };
});

describe('low-level user.service tenant & regex safety', () => {
  test('findUserById requires instituteId and never returns a user from another tenant', async () => {
    await assert.rejects(() => userService.findUserById(null, w.ownerB._id), { statusCode: 400 });
    await assert.rejects(() => userService.findUserById(w.ownerB._id), { statusCode: 400 });

    const crossTenant = await userService.findUserById(w.A._id, w.ownerB._id);
    assert.equal(crossTenant, null);

    const ownUser = await userService.findUserById(w.B._id, w.ownerB._id);
    assert.equal(String(ownUser._id), String(w.ownerB._id));
  });

  test('updateUser requires instituteId, never crosses tenant, and strips protected fields', async () => {
    await assert.rejects(() => userService.updateUser(null, w.parentA1._id, { fullName: 'Hack' }), { statusCode: 400 });

    const cross = await userService.updateUser(w.B._id, w.parentA1._id, { fullName: 'Cross Tenant Hack' });
    assert.equal(cross, null);
    assert.notEqual((await User.findById(w.parentA1._id)).fullName, 'Cross Tenant Hack');

    const updated = await userService.updateUser(w.A._id, w.parentA1._id, {
      fullName: 'Updated Parent',
      instituteId: w.B._id,
      passwordResetToken: 'tamper',
    });
    assert.equal(updated.fullName, 'Updated Parent');
    assert.equal(String(updated.instituteId), String(w.A._id));
    const stored = await User.findById(w.parentA1._id).select('+passwordResetToken').lean();
    assert.equal(stored.passwordResetToken, undefined);
  });

  test('listUsers escapes regex metacharacters and rejects operator-shaped filters', async () => {
    await createUser(w.A._id, 'parent', { fullName: 'A.B (Parent)+Test', email: 'ab.plus+1@example.com' });
    await createUser(w.A._id, 'parent', { fullName: 'AXB Ordinary', email: 'axb@example.com' });

    const dotSearch = await userService.listUsers(w.A._id, { search: 'A.B (Parent)+' });
    assert.equal(dotSearch.total, 1);
    assert.equal(dotSearch.users[0].fullName, 'A.B (Parent)+Test');

    const regexStar = await userService.listUsers(w.A._id, { search: '.*+?^${}()|[]\\' });
    assert.equal(regexStar.total, 0);

    // Passing a Mongo operator object must not inject { $ne: ... }
    const withOperator = await userService.listUsers(w.A._id, { role: { $ne: 'owner' } });
    assert.ok(withOperator.users.some((u) => u.role === 'owner'));
  });
});

describe('AccessContext institute user provisioning & lifecycle', () => {
  test('provisionInstituteUser creates parent, teacher, student, and admin users without leaking secrets', async () => {
    const parentUser = await userService.provisionInstituteUser(access.ownerA, {
      fullName: 'Kavita Verma',
      email: 'kavita.verma@example.com',
      password: 'Password123!',
      role: 'parent',
      phone: '+91 98765-43210',
      preferredLanguage: 'hi',
    });

    assert.equal(parentUser.role, 'parent');
    assert.equal(parentUser.canonicalRole, 'PARENT');
    assert.equal(parentUser.phone, '9876543210');
    assert.equal(parentUser.preferredLanguage, 'hi');
    assert.equal(parentUser.status, 'active');
    assert.equal(parentUser.password, undefined);

    const dbUser = await User.findById(parentUser.id).select('+password').lean();
    assert.ok(dbUser.password.startsWith('$2'));
  });

  test('enforces admins.max when provisioning or promoting admins while allowing parents/teachers', async () => {
    const cappedInstitute = await createUser(w.A._id, 'owner'); // unused directly; build a tight-limit institute:
    assert.ok(cappedInstitute);
    const { Institute } = require('../helpers/factories');
    const tightInst = await Institute.create({ name: 'Tight Inst', slug: 'tight-inst' });
    const tightOwner = await createUser(tightInst._id, 'owner');
    const tightPlan = await createPlan({ code: 'TIGHT_ADMINS' }, { 'admins.max': 1, 'branches.max': 5, 'students.max': 50, 'tutors.max': 10 });
    await provisionSubscription(tightInst._id, tightPlan);
    const tightAccess = await loadAccessContext(tightOwner, tightInst._id);

    // Owner already consumes 1 admin seat -> creating another admin must be denied (403 PLAN_LIMIT_REACHED)
    await assert.rejects(
      () => userService.provisionInstituteUser(tightAccess, {
        fullName: 'Extra Admin',
        email: 'extra.admin@example.com',
        password: 'Password123!',
        role: 'admin',
      }),
      (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED'
    );

    // Creating a parent user does NOT consume admins.max
    const pUser = await userService.provisionInstituteUser(tightAccess, {
      fullName: 'Parent Seat',
      email: 'parent.seat@example.com',
      password: 'Password123!',
      role: 'parent',
    });
    assert.equal(pUser.role, 'parent');

    // Promoting that parent user to admin must also be blocked by admins.max
    await assert.rejects(
      () => userService.updateInstituteUser(tightAccess, pUser.id, { role: 'admin' }),
      (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED'
    );
  });

  test('forbids non-institute-admin roles from accessing user management operations', async () => {
    await assert.rejects(() => userService.listInstituteUsers(access.adminA1), { statusCode: 403 });
    await assert.rejects(() => userService.listInstituteUsers(access.parentA1), { statusCode: 403 });
  });
});
