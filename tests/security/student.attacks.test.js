// Module 09 / Sprint 09 — adversarial attacks on Student Management:
// IDOR / cross-tenant boundaries, parameter tampering, prototype pollution, mass assignment,
// branch status gates, plan limit enforcement, and no-store security.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Student, Branch, User, PlanEntitlement, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');

let http;
let w;
let plan;
let sA1;
let sB1;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter, Branch);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build();
  plan = await createPlan({ code: 'ATTACK' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);

  sA1 = await createStudent(w.A._id, w.a1._id, {
    admissionNumber: 'STU-ATK-0001',
    firstName: 'Alice',
    lastName: 'Target',
    phone: '9811111111',
    status: 'active',
  });

  sB1 = await createStudent(w.B._id, w.b1._id, {
    admissionNumber: 'STU-ATK-0002',
    firstName: 'Bob',
    lastName: 'Foreign',
    phone: '9822222222',
    status: 'active',
  });
});

describe('IDOR and cross-tenant isolation', () => {
  test('Institute B cannot read Institute A student (404, never 403 or 200)', async () => {
    const res = await http.get(`/api/students/${sA1._id}`, { as: w.ownerB });
    assert.equal(res.status, 404);
    assert.equal(res.body.success, false);
    assert.ok(!res.body.data);
  });

  test('Institute B cannot patch Institute A student', async () => {
    const res = await http.patch(`/api/students/${sA1._id}`, { as: w.ownerB, body: { grade: 'Hacked' } });
    assert.equal(res.status, 404);
    const untouched = await Student.findById(sA1._id).unscoped();
    assert.notEqual(untouched.grade, 'Hacked');
  });

  test('Institute B cannot transition status of Institute A student', async () => {
    const res = await http.post(`/api/students/${sA1._id}/status`, { as: w.ownerB, body: { status: 'suspended' } });
    assert.equal(res.status, 404);
    const untouched = await Student.findById(sA1._id).unscoped();
    assert.equal(untouched.status, 'active');
  });

  test('Institute A cannot admit a student into Institute B branch', async () => {
    const res = await http.post('/api/students', {
      as: w.ownerA,
      body: {
        branchId: String(w.b1._id),
        firstName: 'Malicious',
        phone: '9833333333',
      },
    });
    assert.equal(res.status, 404);
  });

  test('branch administrator cannot read or modify student of another branch in same institute', async () => {
    const sA2 = await createStudent(w.A._id, w.a2._id, { admissionNumber: 'STU-ATK-0003' });
    assert.equal((await http.get(`/api/students/${sA2._id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.patch(`/api/students/${sA2._id}`, { as: w.adminA1, body: { grade: 'Hacked' } })).status, 404);
    assert.equal((await http.post(`/api/students/${sA2._id}/status`, { as: w.adminA1, body: { status: 'suspended' } })).status, 404);
  });
});

describe('mass assignment and prototype pollution defenses', () => {
  test('refuses server-controlled and foreign fields in POST /api/students with 400', async () => {
    const forbiddenKeys = ['admissionNumber', 'status', 'instituteId', 'enrollments', 'searchTerms', 'dedupeKey', 'isArchived', 'archivedAt'];
    for (const key of forbiddenKeys) {
      const res = await http.post('/api/students', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          firstName: 'Charlie',
          phone: '9844444444',
          [key]: 'injected-value',
        },
      });
      assert.equal(res.status, 400, `key ${key} should be refused`);
    }
  });

  test('refuses server-controlled fields in PATCH /api/students/:id with 400', async () => {
    const forbiddenKeys = ['branchId', 'status', 'admissionNumber', 'instituteId', 'enrollments', 'searchTerms'];
    for (const key of forbiddenKeys) {
      const res = await http.patch(`/api/students/${sA1._id}`, {
        as: w.ownerA,
        body: {
          grade: 'Class 10',
          [key]: 'injected-value',
        },
      });
      assert.equal(res.status, 400, `key ${key} should be refused`);
    }
  });

  test('refuses __proto__ and constructor injection', async () => {
    const raw = '{"branchId":"' + String(w.a1._id) + '","firstName":"Polluter","phone":"9855555555","__proto__":{"polluted":true}}';
    const res = await http.post('/api/students', {
      as: w.ownerA,
      rawBody: raw,
    });
    assert.equal(res.status, 400);
    assert.equal(({}).polluted, undefined);
  });
});

describe('branch status gate defenses', () => {
  test('writes on suspended branch are refused for branch admin (BRANCH_SUSPENDED) and allowed for institute admin', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).unscoped();

    // Branch admin cannot admit into suspended branch
    const resCreate = await http.post('/api/students', {
      as: w.adminA1,
      body: { branchId: String(w.a1._id), firstName: 'David', phone: '9866666666' },
    });
    assert.equal(resCreate.status, 403);
    assert.equal(resCreate.body.code, 'BRANCH_SUSPENDED');

    // Branch admin cannot update student in suspended branch
    const resPatch = await http.patch(`/api/students/${sA1._id}`, {
      as: w.adminA1,
      body: { grade: 'Class 11' },
    });
    assert.equal(resPatch.status, 403);
    assert.equal(resPatch.body.code, 'BRANCH_SUSPENDED');

    // Institute admin CAN still manage suspended branch
    const resOwnerPatch = await http.patch(`/api/students/${sA1._id}`, {
      as: w.ownerA,
      body: { grade: 'Class 11' },
    });
    assert.equal(resOwnerPatch.status, 200);

    // Reads are unaffected for both
    assert.equal((await http.get(`/api/students/${sA1._id}`, { as: w.adminA1 })).status, 200);
    assert.equal((await http.get(`/api/students/${sA1._id}`, { as: w.ownerA })).status, 200);

    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'active' } }).unscoped();
  });

  test('writes on archived branch are refused for everyone (BRANCH_ARCHIVED)', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'archived' } }).unscoped();

    const resAdmin = await http.patch(`/api/students/${sA1._id}`, { as: w.adminA1, body: { grade: 'Class 12' } });
    assert.equal(resAdmin.status, 403);
    assert.equal(resAdmin.body.code, 'BRANCH_ARCHIVED');

    const resOwner = await http.patch(`/api/students/${sA1._id}`, { as: w.ownerA, body: { grade: 'Class 12' } });
    assert.equal(resOwner.status, 403);
    assert.equal(resOwner.body.code, 'BRANCH_ARCHIVED');

    // Reads still succeed
    assert.equal((await http.get(`/api/students/${sA1._id}`, { as: w.ownerA })).status, 200);

    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'active' } }).unscoped();
  });
});

describe('plan limits and privacy headers', () => {
  test('all student responses emit Cache-Control: no-store', async () => {
    const endpoints = [
      await http.get('/api/students', { as: w.ownerA }),
      await http.get(`/api/students/${sA1._id}`, { as: w.ownerA }),
      await http.patch(`/api/students/${sA1._id}`, { as: w.ownerA, body: { grade: 'Class 10' } }),
    ];
    for (const res of endpoints) {
      assert.equal(res.headers.get('cache-control'), 'no-store');
    }
  });

  test('enforces students.max plan capacity limit', async () => {
    // Drop limit to 1 (which is already occupied by sA1)
    await PlanEntitlement.updateOne({ planId: plan._id, key: 'students.max' }, { $set: { limit: 1 } });

    const res = await http.post('/api/students', {
      as: w.ownerA,
      body: { branchId: String(w.a1._id), firstName: 'OverLimit', phone: '9877777777' },
    });
    assert.equal(res.status, 403);
    assert.equal(res.body.code, 'PLAN_LIMIT_REACHED');

    // Restore limit
    await PlanEntitlement.updateOne({ planId: plan._id, key: 'students.max' }, { $set: { limit: 100 } });
  });
});
