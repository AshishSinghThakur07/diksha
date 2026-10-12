// Module 09 / Sprint 09 — exhaustive authorization matrix for Student Management.
//
// Every role x every student endpoint x every kind of target is checked against an ORACLE written
// from the documented rules (docs/modules/module-09/AUTHORIZATION.md):
//
//   anonymous                              -> 401
//   role does not hold the permission      -> 403   (decided before any resource is looked up)
//   target outside tenant / branch scope   -> 404   (indistinguishable from "does not exist")
//   otherwise                              -> allowed (2xx)

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Student, Branch, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');

let http;
let w;
let sA1;
let sA2;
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
  const plan = await createPlan({ code: 'MATRIX' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);

  sA1 = await createStudent(w.A._id, w.a1._id, {
    admissionNumber: 'STU-MAT-0001',
    status: 'withdrawn',
    enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-06-01'), endReason: 'withdrawn' }],
  });

  sA2 = await createStudent(w.A._id, w.a2._id, {
    admissionNumber: 'STU-MAT-0002',
    status: 'withdrawn',
    enrollments: [{ branchId: w.a2._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-06-01'), endReason: 'withdrawn' }],
  });

  sB1 = await createStudent(w.B._id, w.b1._id, {
    admissionNumber: 'STU-MAT-0003',
    status: 'withdrawn',
    enrollments: [{ branchId: w.b1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-06-01'), endReason: 'withdrawn' }],
  });
});

const GHOST = { _id: '64b64b64b64b64b64b64b64b' };

const PERM = {
  create: 'student.create',
  read: 'student.read',
  update: 'student.update',
  manageStatus: 'student.manage_status',
  archive: 'student.archive',
};

const ROLE_PERMS = {
  anonymous: [],
  superAdmin: [], // SUPER_ADMIN has NO student permissions (deliberate design)
  ownerA: [PERM.create, PERM.read, PERM.update, PERM.manageStatus, PERM.archive],
  ownerB: [PERM.create, PERM.read, PERM.update, PERM.manageStatus, PERM.archive],
  adminA1: [PERM.create, PERM.read, PERM.update, PERM.manageStatus], // BRANCH_ADMIN cannot archive
  adminA2: [PERM.create, PERM.read, PERM.update, PERM.manageStatus],
  adminNoBranch: [PERM.create, PERM.read, PERM.update, PERM.manageStatus],
  tutorA1: [],
  studentA1: [],
  parentA1: [],
};

const VISIBLE_STUDENTS = {
  superAdmin: () => [],
  ownerA: () => [sA1, sA2],
  ownerB: () => [sB1],
  adminA1: () => [sA1],
  adminA2: () => [sA2],
  adminNoBranch: () => [],
  tutorA1: () => [],
  studentA1: () => [],
  parentA1: () => [],
};

const resetStudent = async (studentDoc) => {
  if (!studentDoc || studentDoc._id === GHOST._id) return;
  await Student.updateOne(
    { _id: studentDoc._id },
    {
      $set: {
        status: 'withdrawn',
        isArchived: false,
        archivedAt: null,
        grade: 'Class 10',
      },
    }
  ).unscoped();
};

const ENDPOINTS = [
  {
    name: 'GET   /api/students/:id',
    perm: PERM.read,
    call: (s, as) => http.get(`/api/students/${s._id}`, { as }),
  },
  {
    name: 'PATCH /api/students/:id',
    perm: PERM.update,
    call: (s, as) => http.patch(`/api/students/${s._id}`, { as, body: { grade: 'Class 12' } }),
    after: resetStudent,
  },
  {
    name: 'POST  /api/students/:id/status',
    perm: PERM.manageStatus,
    call: (s, as) => http.post(`/api/students/${s._id}/status`, { as, body: { status: 'active', reason: 'Back to study' } }),
    after: resetStudent,
  },
  {
    name: 'POST  /api/students/:id/archive',
    perm: PERM.archive,
    call: (s, as) => http.post(`/api/students/${s._id}/archive`, { as, body: { reason: 'Graduated or withdrawn' } }),
    after: resetStudent,
  },
];

const oracle = (roleName, endpoint, target) => {
  if (roleName === 'anonymous') return 401;
  if (!ROLE_PERMS[roleName].includes(endpoint.perm)) return 403;
  const visible = VISIBLE_STUDENTS[roleName]().some((s) => String(s._id) === String(target._id));
  return visible ? 'allowed' : 404;
};

const ROLES = () => ({
  anonymous: null,
  superAdmin: w.superAdmin,
  ownerA: w.ownerA,
  ownerB: w.ownerB,
  adminA1: w.adminA1,
  adminA2: w.adminA2,
  adminNoBranch: w.adminNoBranch,
  tutorA1: w.tutorA1,
  studentA1: w.studentA1,
  parentA1: w.parentA1,
});

const TARGETS = () => ({
  'own branch student (sA1)': sA1,
  'sibling branch student (sA2)': sA2,
  'other tenant student (sB1)': sB1,
  'nonexistent student id': GHOST,
});

for (const endpoint of ENDPOINTS) {
  test(`${endpoint.name}: every role x every target matches documented rules`, async () => {
    const mismatches = [];
    let checked = 0;

    for (const [roleName, user] of Object.entries(ROLES())) {
      for (const [targetName, target] of Object.entries(TARGETS())) {
        await resetStudent(sA1);
        await resetStudent(sA2);
        await resetStudent(sB1);

        const expected = oracle(roleName, endpoint, target);
        const res = await endpoint.call(target, user);
        checked += 1;

        const ok = expected === 'allowed' ? res.status >= 200 && res.status < 300 : res.status === expected;
        if (!ok) {
          mismatches.push(`${roleName} -> ${targetName}: expected ${expected}, got ${res.status} ${res.body && res.body.message}`);
        }

        if (expected !== 'allowed') {
          assert.ok(!(res.body && res.body.data && res.body.data.student), `${roleName} -> ${targetName}: denied response leaked student data`);
        }

        if (endpoint.after) await endpoint.after(target);
      }
    }

    assert.equal(checked, 40);
    assert.deepEqual(mismatches, [], `\n${mismatches.join('\n')}`);
  });
}

test('POST /api/students (create): role and branch scope authorization', async () => {
  // ownerA can create in any of A's branches
  assert.equal((await http.post('/api/students', { as: w.ownerA, body: { branchId: String(w.a1._id), firstName: 'John', phone: '9811111111' } })).status, 201);
  assert.equal((await http.post('/api/students', { as: w.ownerA, body: { branchId: String(w.a2._id), firstName: 'Jane', phone: '9822222222' } })).status, 201);

  // adminA1 can only create in a1, not a2
  assert.equal((await http.post('/api/students', { as: w.adminA1, body: { branchId: String(w.a1._id), firstName: 'Jim', phone: '9833333333' } })).status, 201);
  assert.equal((await http.post('/api/students', { as: w.adminA1, body: { branchId: String(w.a2._id), firstName: 'Jill', phone: '9844444444' } })).status, 404);

  // adminNoBranch has no granted branch -> 404
  assert.equal((await http.post('/api/students', { as: w.adminNoBranch, body: { branchId: String(w.a1._id), firstName: 'Jack', phone: '9855555555' } })).status, 404);

  // Roles without student.create -> 403
  for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) {
    assert.equal((await http.post('/api/students', { as: w[who], body: { branchId: String(w.a1._id), firstName: 'Joe', phone: '9866666666' } })).status, 403, who);
  }

  // Cross-tenant branch attempt -> 404
  assert.equal((await http.post('/api/students', { as: w.ownerA, body: { branchId: String(w.b1._id), firstName: 'Josh', phone: '9877777777' } })).status, 404);
});
