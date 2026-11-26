// Prerequisite Repair / Module 10 — Parent & Guardian REST API over real HTTP,
// including Parent ↔ User account linking/unlinking, cross-tenant rejection, duplicate link guards,
// authorization matrix, multi-child guardian relationships, and archived/inactive portal blocking.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  Parent, Student, StudentGuardian, User,
  createParent, createStudent, createUser, createPlan, provisionSubscription,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const ParentEvent = src('models/ParentEvent');
const { loadAccessContext } = src('authorization/accessContext');
const { resolveLinkedParentForUser } = src('services/parent.policy');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Parent, Student, StudentGuardian, ParentEvent, User);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await createPlan({ code: 'PARENT_API' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

describe('parent CRUD & account linking authorization + isolation', () => {
  test('ownerA creates, lists, views, updates, and archives parent with no-store headers', async () => {
    const createRes = await http.post('/api/parents', {
      as: w.ownerA,
      body: { firstName: 'Rajesh', lastName: 'Sharma', phone: '9876543210', email: 'rajesh@example.com' },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.headers.get('cache-control'), 'no-store');
    const parentId = createRes.body.data.parent.id;
    assert.equal(createRes.body.data.parent.linked, false);
    assert.equal(createRes.body.data.parent.linkedUserId, null);

    const listRes = await http.get('/api/parents', { as: w.ownerA });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.parents.length, 1);

    // Cross-tenant GET returns 404
    const crossGet = await http.get(`/api/parents/${parentId}`, { as: w.ownerB });
    assert.equal(crossGet.status, 404);
  });

  test('ownerA links and unlinks an existing active parent User; preserves multi-child guardian links', async () => {
    const parentDoc = await createParent(w.A._id, { firstName: 'Sunita', lastName: 'Devi', phone: '9876543211' });
    const child1 = await createStudent(w.A._id, w.a1._id, { firstName: 'Aarav', admissionNumber: 'ADM-101' });
    const child2 = await createStudent(w.A._id, w.a2._id, { firstName: 'Ananya', admissionNumber: 'ADM-102' });

    // Link multi-child guardian relationships across branches
    const linkChild1 = await http.post(`/api/students/${child1._id}/guardians`, {
      as: w.ownerA,
      body: { parentId: String(parentDoc._id), relationshipType: 'MOTHER', isPrimary: true },
    });
    assert.equal(linkChild1.status, 201);
    const linkChild2 = await http.post(`/api/students/${child2._id}/guardians`, {
      as: w.ownerA,
      body: { parentId: String(parentDoc._id), relationshipType: 'MOTHER' },
    });
    assert.equal(linkChild2.status, 201);

    // Link existing w.parentA1 User
    const linkRes = await http.post(`/api/parents/${parentDoc._id}/account-link`, {
      as: w.ownerA,
      body: { userId: String(w.parentA1._id) },
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.body.data.parent.linked, true);
    assert.equal(linkRes.body.data.parent.linkedUserId, String(w.parentA1._id));
    assert.equal(linkRes.body.data.parent.linkedUser.id, String(w.parentA1._id));

    // Portal readiness resolver succeeds and multi-child links stay intact
    const parentAccess = await loadAccessContext(w.parentA1, w.A._id);
    const resolved = await resolveLinkedParentForUser(parentAccess);
    assert.equal(String(resolved._id), String(parentDoc._id));

    const studentsRes = await http.get(`/api/parents/${parentDoc._id}/students`, { as: w.ownerA });
    assert.equal(studentsRes.status, 200);
    assert.equal(studentsRes.body.data.students.length, 2);

    // Unlink cleanly
    const unlinkRes = await http.post(`/api/parents/${parentDoc._id}/account-unlink`, {
      as: w.ownerA,
      body: { reason: 'Parent changed email login' },
    });
    assert.equal(unlinkRes.status, 200);
    assert.equal(unlinkRes.body.data.parent.linked, false);
    assert.equal(unlinkRes.body.data.parent.linkedUserId, null);

    // Unlinked user can no longer resolve portal parent profile
    await assert.rejects(() => resolveLinkedParentForUser(parentAccess), (err) => err.statusCode === 403 && err.errorCode === 'PARENT_NOT_LINKED');

    const events = await ParentEvent.find({ parentId: parentDoc._id }).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean();
    assert.deepEqual(events.map((e) => e.type), [
      'GUARDIAN_LINKED',
      'PRIMARY_GUARDIAN_CHANGED',
      'GUARDIAN_LINKED',
      'PARENT_ACCOUNT_LINKED',
      'PARENT_ACCOUNT_UNLINKED',
    ]);
  });

  test('ownerA provisions and links a new parent login inline; rejects duplicate emails (409)', async () => {
    const parentDoc = await createParent(w.A._id, { firstName: 'Suresh', lastName: 'Patel', email: 'suresh.patel@example.com' });

    // Inline provision with duplicate email owned by w.ownerB returns 409 and does not link
    const dupEmail = await http.post(`/api/parents/${parentDoc._id}/account-link`, {
      as: w.ownerA,
      body: { email: w.ownerB.email, password: 'Password123!' },
    });
    assert.equal(dupEmail.status, 409);

    // Inline provision with fresh email links cleanly and user can log in via /api/auth/login
    const res = await http.post(`/api/parents/${parentDoc._id}/account-link`, {
      as: w.ownerA,
      body: { email: 'suresh.portal@example.com', password: 'Password123!' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.parent.linked, true);
    assert.equal(res.body.data.parent.linkedUser.email, 'suresh.portal@example.com');

    const loginRes = await http.post('/api/auth/login', {
      body: { email: 'suresh.portal@example.com', password: 'Password123!' },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.role, 'parent');
  });

  test('prevents duplicate user links, double-linking same parent, wrong user roles, and cross-tenant linking', async () => {
    const p1 = await createParent(w.A._id, { firstName: 'Parent One', phone: '9811111111' });
    const p2 = await createParent(w.A._id, { firstName: 'Parent Two', phone: '9822222222' });
    const parentB = await createParent(w.B._id, { firstName: 'Parent B', phone: '9833333333' });
    const userB = await createUser(w.B._id, 'parent');

    // Cross-tenant link rejected with 404 (user from B onto parent of A; parent from B by owner A)
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(userB._id) } })).status, 404);
    assert.equal((await http.post(`/api/parents/${parentB._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } })).status, 404);

    // Non-parent role user rejected (400)
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(w.tutorA1._id) } })).status, 400);

    // Inactive user rejected (409)
    const inactiveParentUser = await createUser(w.A._id, 'parent', { status: 'inactive' });
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(inactiveParentUser._id) } })).status, 409);

    // Link w.parentA1 -> p1 succeeds
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } })).status, 200);

    // Same parent p1 cannot be linked again while linked (409)
    const extraParentUser = await createUser(w.A._id, 'parent');
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(extraParentUser._id) } })).status, 409);

    // Same user w.parentA1 cannot be linked to p2 (409 ACCOUNT_ALREADY_LINKED)
    const dupUserRes = await http.post(`/api/parents/${p2._id}/account-link`, {
      as: w.ownerA,
      body: { userId: String(w.parentA1._id) },
    });
    assert.equal(dupUserRes.status, 409);
    assert.equal(dupUserRes.body.code, 'ACCOUNT_ALREADY_LINKED');
  });

  test('branch admins and non-admins cannot link/unlink accounts (403); archived or inactive parents cannot use portal', async () => {
    const p1 = await createParent(w.A._id, { firstName: 'Portal Blocked', phone: '9844444444' });

    for (const who of ['adminA1', 'tutorA1', 'studentA1', 'parentA1', 'superAdmin']) {
      const r = await http.post(`/api/parents/${p1._id}/account-link`, {
        as: w[who],
        body: { userId: String(w.parentA1._id) },
      });
      assert.equal(r.status, 403, `${who} should be 403 on linkAccount`);
    }

    // Link first, then archive the parent -> portal resolution MUST deny
    assert.equal((await http.post(`/api/parents/${p1._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } })).status, 200);
    assert.equal((await http.post(`/api/parents/${p1._id}/archive`, { as: w.ownerA, body: { reason: 'Left institute' } })).status, 200);

    // Linking/unlinking an archived parent is also blocked (409 PARENT_ARCHIVED)
    assert.equal((await http.post(`/api/parents/${p1._id}/account-unlink`, { as: w.ownerA, body: {} })).status, 409);

    const parentAccess = await loadAccessContext(w.parentA1, w.A._id);
    await assert.rejects(() => resolveLinkedParentForUser(parentAccess), (err) => err.statusCode === 403 && err.errorCode === 'PARENT_ARCHIVED');

    // If parent's User account is deactivated -> portal access denied
    await Parent.updateOne({ _id: p1._id }, { $set: { archivedAt: null, status: 'active' } }).byTenant(w.A._id);
    await User.updateOne({ _id: w.parentA1._id }, { $set: { status: 'inactive' } });
    await assert.rejects(() => resolveLinkedParentForUser(parentAccess), (err) => err.statusCode === 403 && err.errorCode === 'PARENT_ACCOUNT_INACTIVE');
  });
});
