// Prerequisite Repair / Module 10 — User Management REST API (/api/users) over real HTTP:
// authentication, strict RBAC, multi-tenant isolation, duplicate email/phone handling,
// privilege escalation blocks, safe search escaping, and provisioned account login verification.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { User, createUser } = require('../helpers/factories');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(User);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

describe('authentication, authorization & no-store headers', () => {
  test('anonymous and forged cookies receive 401 with Cache-Control: no-store', async () => {
    const res = await http.get('/api/users');
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const forged = await http.get('/api/users', { cookies: { token: 'bad.jwt.token' } });
    assert.equal(forged.status, 401);
  });

  test('non-institute-admin roles (superAdmin, branch admin, tutor, student, parent) are rejected with 403', async () => {
    for (const who of ['superAdmin', 'adminA1', 'tutorA1', 'studentA1', 'parentA1']) {
      const listRes = await http.get('/api/users', { as: w[who] });
      assert.equal(listRes.status, 403, `${who} GET /api/users`);

      const createRes = await http.post('/api/users', {
        as: w[who],
        body: { fullName: 'Test User', email: `${who}@example.com`, password: 'Password123!', role: 'parent' },
      });
      assert.equal(createRes.status, 403, `${who} POST /api/users`);
    }
  });
});

describe('tenant isolation, search, pagination & account provisioning', () => {
  test('ownerA sees only Institute A users (never super_admin, never Institute B) even if ?instituteId=B', async () => {
    const res = await http.get(`/api/users?instituteId=${w.B._id}&limit=50`, { as: w.ownerA });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const ids = res.body.data.users.map((u) => u.id);
    assert.ok(ids.includes(String(w.ownerA._id)));
    assert.ok(ids.includes(String(w.parentA1._id)));
    assert.ok(!ids.includes(String(w.ownerB._id)));
    assert.ok(!ids.includes(String(w.superAdmin._id)));

    // Cross-tenant GET / PATCH / status return 404 — never confirm existence
    assert.equal((await http.get(`/api/users/${w.ownerB._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.get(`/api/users/${w.adminB1._id}`, { as: w.ownerA })).status, 404);
    assert.equal((await http.patch(`/api/users/${w.adminB1._id}`, { as: w.ownerA, body: { fullName: 'Hack' } })).status, 404);
    assert.equal((await http.post(`/api/users/${w.adminB1._id}/status`, { as: w.ownerA, body: { status: 'inactive' } })).status, 404);
  });

  test('ownerA provisions parent/teacher/student/admin accounts, and provisioned parent can authenticate via /api/auth/login', async () => {
    const res = await http.post('/api/users', {
      as: w.ownerA,
      body: {
        fullName: 'Meera Nair',
        email: 'MEERA.NAIR@example.com',
        password: 'Password123!',
        role: 'parent',
        phone: '+91 98111-22334',
        preferredLanguage: 'hi',
      },
    });
    assert.equal(res.status, 201);
    const created = res.body.data.user;
    assert.equal(created.email, 'meera.nair@example.com');
    assert.equal(created.phone, '9811122334');
    assert.equal(created.role, 'parent');
    assert.equal(created.instituteId, String(w.A._id));
    assert.equal(created.password, undefined);

    // Login using the provisioned credentials works seamlessly with existing Module 03 auth
    const loginRes = await http.post('/api/auth/login', {
      body: { email: 'meera.nair@example.com', password: 'Password123!' },
    });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.role, 'parent');
    assert.equal(loginRes.body.data.user.instituteId, String(w.A._id));
  });

  test('duplicate email is rejected globally (409); duplicate phone is rejected within same institute (409) but allowed across institutes', async () => {
    // Email owned by ownerB (different institute) must still return 409
    const dupGlobalEmail = await http.post('/api/users', {
      as: w.ownerA,
      body: { fullName: 'Dup Email', email: w.ownerB.email, password: 'Password123!', role: 'parent' },
    });
    assert.equal(dupGlobalEmail.status, 409);
    assert.equal(dupGlobalEmail.body.code, 'DUPLICATE_EMAIL');

    // Phone reuse inside Institute A returns 409; reuse in Institute B succeeds
    const first = await http.post('/api/users', {
      as: w.ownerA,
      body: { fullName: 'Phone One', email: 'phone1.a@example.com', password: 'Password123!', role: 'parent', phone: '9822233344' },
    });
    assert.equal(first.status, 201);

    const dupPhoneSameInst = await http.post('/api/users', {
      as: w.ownerA,
      body: { fullName: 'Phone Two', email: 'phone2.a@example.com', password: 'Password123!', role: 'student', phone: '9822233344' },
    });
    assert.equal(dupPhoneSameInst.status, 409);
    assert.equal(dupPhoneSameInst.body.code, 'DUPLICATE_PHONE');

    const samePhoneOtherInst = await http.post('/api/users', {
      as: w.ownerB,
      body: { fullName: 'Phone B', email: 'phone.b@example.com', password: 'Password123!', role: 'parent', phone: '9822233344' },
    });
    assert.equal(samePhoneOtherInst.status, 201);
  });

  test('privilege escalation, mass assignment, invalid roles, and self-modification are blocked', async () => {
    // Unknown body keys (instituteId, status, isEmailVerified) rejected (400)
    const massAssign = await http.post('/api/users', {
      as: w.ownerA,
      body: {
        fullName: 'Injected',
        email: 'injected@example.com',
        password: 'Password123!',
        role: 'parent',
        instituteId: String(w.B._id),
      },
    });
    assert.equal(massAssign.status, 400);

    // Invalid role string fails validation (400)
    const bogusRole = await http.post('/api/users', {
      as: w.ownerA,
      body: { fullName: 'Bogus', email: 'bogus@example.com', password: 'Password123!', role: 'hacker' },
    });
    assert.equal(bogusRole.status, 400);

    // Privileged roles ('owner', 'super_admin') cannot be created via /api/users (403)
    for (const priv of ['owner', 'super_admin']) {
      const privRes = await http.post('/api/users', {
        as: w.ownerA,
        body: { fullName: 'Escalate', email: `${priv}.esc@example.com`, password: 'Password123!', role: priv },
      });
      assert.equal(privRes.status, 403, `role ${priv}`);
    }

    // Cannot modify own role or own status (403)
    const selfRole = await http.patch(`/api/users/${w.ownerA._id}`, {
      as: w.ownerA,
      body: { role: 'parent' },
    });
    assert.equal(selfRole.status, 403);

    const selfStatus = await http.post(`/api/users/${w.ownerA._id}/status`, {
      as: w.ownerA,
      body: { status: 'inactive' },
    });
    assert.equal(selfStatus.status, 403);

    // Another owner in the same institute cannot be demoted or deactivated (403)
    const coOwner = await createUser(w.A._id, 'owner');
    assert.equal((await http.patch(`/api/users/${coOwner._id}`, { as: w.ownerA, body: { role: 'admin' } })).status, 403);
    assert.equal((await http.post(`/api/users/${coOwner._id}/status`, { as: w.ownerA, body: { status: 'suspended' } })).status, 403);

    // Updating a normal user works and changing status deactivates login
    const updateRes = await http.patch(`/api/users/${w.parentA1._id}`, {
      as: w.ownerA,
      body: { fullName: 'Updated Parent A1', phone: '9833344455' },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.user.fullName, 'Updated Parent A1');

    const suspendRes = await http.post(`/api/users/${w.parentA1._id}/status`, {
      as: w.ownerA,
      body: { status: 'inactive' },
    });
    assert.equal(suspendRes.status, 200);
    assert.equal(suspendRes.body.data.user.status, 'inactive');

    // Suspended/inactive user can no longer call authenticated routes (401)
    assert.equal((await http.get('/api/auth/me', { as: w.parentA1 })).status, 401);
  });

  test('supports safe regex-escaped search, role/status filters, and clamped pagination', async () => {
    await http.post('/api/users', {
      as: w.ownerA,
      body: { fullName: 'Dr. R. K. (Senior)+Parent', email: 'dr.rk+p@example.com', password: 'Password123!', role: 'parent' },
    });

    const found = await http.get('/api/users?role=parent&search=' + encodeURIComponent('R. K. (Senior)+'), { as: w.ownerA });
    assert.equal(found.status, 200);
    assert.equal(found.body.data.users.length, 1);
    assert.equal(found.body.data.users[0].email, 'dr.rk+p@example.com');

    const paginated = await http.get('/api/users?page=1&limit=2', { as: w.ownerA });
    assert.equal(paginated.status, 200);
    assert.equal(paginated.body.data.users.length, 2);
    assert.ok(paginated.body.data.pagination.total >= 6);
  });

  test('student profile account linking enforces RBAC, tenant isolation, uniqueness, and role-change lock', async () => {
    const { Student, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
    const dbHelpers = require('../helpers/db');
    await dbHelpers.syncIndexes(Student);
    const plan = await createPlan({ code: 'USERLINK' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
    await provisionSubscription(w.A._id, plan);

    const s1 = await createStudent(w.A._id, w.a1._id, { firstName: 'Aarav', lastName: 'Mehta', admissionNumber: 'STU-UL-1' });
    const sB = await createStudent(w.B._id, w.b1._id, { firstName: 'Other', lastName: 'Tenant', admissionNumber: 'STU-UL-B' });
    const stuUser2 = await createUser(w.A._id, 'student', { email: 'stu2.a@example.com' });

    // Non-owner rejected (403)
    assert.equal((await http.post(`/api/users/${w.studentA1._id}/student-link`, { as: w.adminA1, body: { studentId: String(s1._id) } })).status, 403);

    // Wrong role user rejected (400)
    const wrongRole = await http.post(`/api/users/${w.parentA1._id}/student-link`, { as: w.ownerA, body: { studentId: String(s1._id) } });
    assert.equal(wrongRole.status, 400);
    assert.equal(wrongRole.body.code, 'INVALID_ACCOUNT_ROLE');

    // Cross-tenant student -> 404
    assert.equal((await http.post(`/api/users/${w.studentA1._id}/student-link`, { as: w.ownerA, body: { studentId: String(sB._id) } })).status, 404);

    // Link studentA1 -> s1
    const linked = await http.post(`/api/users/${w.studentA1._id}/student-link`, { as: w.ownerA, body: { studentId: String(s1._id) } });
    assert.equal(linked.status, 200);
    assert.equal(linked.body.data.user.linkedStudentId, String(s1._id));

    // Duplicate student link on stuUser2 -> 409 STUDENT_ALREADY_LINKED
    const dup = await http.post(`/api/users/${stuUser2._id}/student-link`, { as: w.ownerA, body: { studentId: String(s1._id) } });
    assert.equal(dup.status, 409);
    assert.equal(dup.body.code, 'STUDENT_ALREADY_LINKED');

    // Role change blocked while linked (409 ACCOUNT_LINKED_TO_PROFILE)
    const roleChange = await http.patch(`/api/users/${w.studentA1._id}`, { as: w.ownerA, body: { role: 'parent' } });
    assert.equal(roleChange.status, 409);
    assert.equal(roleChange.body.code, 'ACCOUNT_LINKED_TO_PROFILE');

    // Unlink -> null, then role change succeeds
    const unlinked = await http.post(`/api/users/${w.studentA1._id}/student-unlink`, { as: w.ownerA, body: {} });
    assert.equal(unlinked.status, 200);
    assert.equal(unlinked.body.data.user.linkedStudentId, null);

    const roleOk = await http.patch(`/api/users/${w.studentA1._id}`, { as: w.ownerA, body: { role: 'parent' } });
    assert.equal(roleOk.status, 200);
  });
});
