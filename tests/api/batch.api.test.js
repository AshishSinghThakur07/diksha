// Module 12 / Sprint 09 — the Batch API over HTTP (the real Express app, signed-JWT cookies): authentication,
// per-endpoint permissions, tenant/branch scope, roster integrity under duplicates and capacity, the tutor
// contract, and the 10 mandatory security scenarios from the module brief.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Membership, Tutor, TutorBranchAssignment, createStudent, createTutor, createTutorBranchAssignment } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Student = src('models/Student');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Batch, Student, Branch, Membership, Tutor, TutorBranchAssignment);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const get = (path, as, extra = {}) => http.get(`/api/batches${path}`, { as, ...extra });
const create = (as, body) => http.post('/api/batches', { as, body });
const assignedTutor = async (instituteId = w.A._id, branchId = w.a1._id, overrides = {}) => {
  const tutor = await createTutor(instituteId, overrides);
  await createTutorBranchAssignment(instituteId, tutor._id, branchId);
  return tutor;
};
const ROLES_WITHOUT_BATCH_ACCESS = ['superAdmin', 'tutorA1', 'studentA1', 'parentA1'];

describe('authentication and the permission of each endpoint', () => {
  test('anonymous callers are 401 on every endpoint', async () => {
    const b = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'B1', batchCode: 'B1' });
    const calls = [
      ['get', ''], ['get', `/${b._id}`], ['patch', `/${b._id}`], ['post', `/${b._id}/archive`],
      ['post', `/${b._id}/students`], ['post', `/${b._id}/tutors`],
    ];
    for (const [method, path] of calls) {
      const res = await http[method](`/api/batches${path}`, { body: method === 'get' ? undefined : {} });
      assert.equal(res.status, 401, `${method} ${path}`);
    }
  });

  test('roles without batch permissions get 403 on every endpoint — and learn nothing', async () => {
    const b = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'B1', batchCode: 'B1' });
    for (const who of ROLES_WITHOUT_BATCH_ACCESS) {
      for (const [method, path, body] of [
        ['get', ''], ['get', `/${b._id}`], ['patch', `/${b._id}`, { name: 'x' }], ['post', `/${b._id}/archive`, {}],
      ]) {
        const res = await http[method](`/api/batches${path}`, { as: w[who], body });
        assert.equal(res.status, 403, `${who} ${method} ${path}`);
        assert.equal(res.body.data, undefined);
      }
    }
  });

  test('a branch administrator cannot archive (403) but can create, read and update on their own branch', async () => {
    const created = await create(w.adminA1, { branchId: String(w.a1._id), name: 'A1 Batch', batchCode: 'AB1' });
    assert.equal(created.status, 201, created.text);
    const id = created.body.data.batch.id;
    assert.equal((await http.post(`/api/batches/${id}/archive`, { as: w.adminA1, body: {} })).status, 403);
    assert.equal((await http.patch(`/api/batches/${id}`, { as: w.adminA1, body: { name: 'Renamed' } })).status, 200);
    assert.equal((await get(`/${id}`, w.adminA1)).status, 200);
  });

  test('`no-store` on every answer, success and failure alike', async () => {
    const b = await Batch.create({ instituteId: w.A._id, branchId: w.a1._id, name: 'B1', batchCode: 'B1' });
    const answers = [await get('', w.ownerA), await get('', null), await get('', w.tutorA1), await get(`/${b._id}`, w.ownerA)];
    for (const res of answers) assert.equal(res.headers.get('cache-control'), 'no-store');
  });
});

describe('the happy path over HTTP', () => {
  test('create → list → get → update → archive', async () => {
    const created = await create(w.ownerA, { branchId: String(w.a1._id), name: 'Morning Batch', batchCode: 'MB-01', capacity: 2 });
    assert.equal(created.status, 201, created.text);
    const id = created.body.data.batch.id;
    assert.equal(created.body.data.batch.seatsUsed, 0);
    assert.equal(created.body.data.batch.seatsLeft, 2);

    const list = await get('', w.ownerA);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.pagination.total, 1);

    const got = await get(`/${id}`, w.ownerA);
    assert.equal(got.status, 200);
    assert.equal(got.body.data.batch.name, 'Morning Batch');

    const updated = await http.patch(`/api/batches/${id}`, { as: w.ownerA, body: { name: 'Evening Batch' } });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.batch.name, 'Evening Batch');

    const archived = await http.post(`/api/batches/${id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archived.status, 200);
    assert.equal(archived.body.data.batch.archived, true);
    assert.equal((await get('', w.ownerA)).body.data.pagination.total, 1); // archived batches still list (status filter, not hidden)
  });

  test('a batch code must be unique within the branch, and strict bodies reject unknown keys', async () => {
    await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'DUP' });
    const dup = await create(w.ownerA, { branchId: String(w.a1._id), name: 'B2', batchCode: 'DUP' });
    assert.equal(dup.status, 409);

    const massAssignment = await create(w.ownerA, { branchId: String(w.a1._id), name: 'B3', batchCode: 'B3', status: 'archived' });
    assert.equal(massAssignment.status, 400);
  });
});

describe('student enrollment', () => {
  const setup = async () => {
    const created = await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1', capacity: 1 });
    return created.body.data.batch.id;
  };

  test('enroll, duplicate rejected, capacity enforced, then remove', async () => {
    const id = await setup();
    const s1 = await createStudent(w.A._id, w.a1._id);
    const s2 = await createStudent(w.A._id, w.a1._id);

    const enrolled = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s1._id) } });
    assert.equal(enrolled.status, 200, enrolled.text);
    assert.equal(enrolled.body.data.batch.seatsUsed, 1);

    const duplicate = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s1._id) } });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'DUPLICATE_ENROLLMENT');

    const full = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s2._id) } });
    assert.equal(full.status, 409);
    assert.equal(full.body.code, 'BATCH_FULL');

    const removed = await http.delete(`/api/batches/${id}/students/${s1._id}`, { as: w.ownerA });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.batch.seatsUsed, 0);

    const nowFits = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s2._id) } });
    assert.equal(nowFits.status, 200);
  });

  test('a student from another branch cannot be enrolled (branch mismatch)', async () => {
    const id = await setup();
    const other = await createStudent(w.A._id, w.a2._id);
    const res = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(other._id) } });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, 'BRANCH_MISMATCH');
  });

  test('a withdrawn student cannot be enrolled', async () => {
    const id = await setup();
    const withdrawn = await createStudent(w.A._id, w.a1._id, {
      status: 'withdrawn',
      enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-06-01'), endReason: 'withdrawn' }],
    });
    const res = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(withdrawn._id) } });
    assert.equal(res.status, 409);
    assert.equal(res.body.code, 'STUDENT_NOT_ACTIVE');
  });

  test("a student outside the institute's/branch admin's scope is a 404, not a 403 — ids are never probed", async () => {
    const id = await setup();
    const foreign = await createStudent(w.B._id, w.b1._id);
    const res = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(foreign._id) } });
    assert.equal(res.status, 404);

    const otherBranchStudent = await createStudent(w.A._id, w.a2._id);
    const res2 = await http.post(`/api/batches/${id}/students`, { as: w.adminA1, body: { studentId: String(otherBranchStudent._id) } });
    assert.equal(res2.status, 404); // adminA1 has no grant on a2, so the student itself is unseen before the branch-mismatch check
  });
});

describe('tutor assignment (Module 11 Tutor + TutorBranchAssignment)', () => {
  const setup = async () => {
    const created = await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' });
    return created.body.data.batch.id;
  };

  test('assign an active, branch-assigned tutor; duplicate assignment rejected; then remove', async () => {
    const id = await setup();
    const tutor = await assignedTutor(w.A._id, w.a1._id, { firstName: 'Riya', lastName: 'Verma' });
    const assigned = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(tutor._id) } });
    assert.equal(assigned.status, 200, assigned.text);
    assert.equal(assigned.body.data.batch.tutors.length, 1);
    assert.equal(assigned.body.data.batch.tutors[0].name, 'Riya Verma');

    const duplicate = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(tutor._id) } });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'DUPLICATE_ASSIGNMENT');

    const removed = await http.delete(`/api/batches/${id}/tutors/${tutor._id}`, { as: w.ownerA });
    assert.equal(removed.status, 200);
    assert.equal(removed.body.data.batch.tutors.length, 0);
  });

  test('a plain User id, an unassigned tutor, and an inactive/archived tutor are all 404', async () => {
    const id = await setup();
    const asStudentUser = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(w.studentA1._id) } });
    assert.equal(asStudentUser.status, 404);

    // Login user (even with TUTOR role) is not a Tutor record
    const loginUserOnly = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(w.tutorA1._id) } });
    assert.equal(loginUserOnly.status, 404);

    const unassigned = await createTutor(w.A._id);
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(unassigned._id) } })).status, 404);

    const inactive = await assignedTutor(w.A._id, w.a1._id, { status: 'inactive' });
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(inactive._id) } })).status, 404);

    const archived = await assignedTutor(w.A._id, w.a1._id, { status: 'archived', archivedAt: new Date() });
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(archived._id) } })).status, 404);
  });

  test("a tutor from a different institute cannot be assigned, even by that tutor's own id guessed correctly", async () => {
    const id = await setup();
    const foreignTutor = await assignedTutor(w.B._id, w.b1._id);
    const res = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(foreignTutor._id) } });
    assert.equal(res.status, 404);
  });
});

describe('the 10 mandatory security scenarios', () => {
  test('1. Institute A cannot list or read Institute B\'s batches', async () => {
    const theirs = await Batch.create({ instituteId: w.B._id, branchId: w.b1._id, name: 'B1', batchCode: 'B' });
    assert.equal((await get('', w.ownerA)).body.data.pagination.total, 0);
    assert.equal((await get(`/${theirs._id}`, w.ownerA)).status, 404);
  });

  test('2. A branch user cannot modify another branch\'s batch without permission', async () => {
    const north = await Batch.create({ instituteId: w.A._id, branchId: w.a2._id, name: 'North', batchCode: 'N1' });
    assert.equal((await http.patch(`/api/batches/${north._id}`, { as: w.adminA1, body: { name: 'x' } })).status, 404);
  });

  test('3. A student cannot be enrolled in a batch outside the student\'s authorized institute scope', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    const foreignStudent = await createStudent(w.B._id, w.b1._id);
    const res = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(foreignStudent._id) } });
    assert.equal(res.status, 404);
  });

  test('4. A tutor cannot be assigned across unauthorized institute or branch boundaries', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    // A real Tutor of institute A, assigned to branch a2 only (not a1), and one with no branch assignment at all.
    const otherBranchTutor = await assignedTutor(w.A._id, w.a2._id);
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(otherBranchTutor._id) } })).status, 404);

    const unassignedTutor = await createTutor(w.A._id);
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(unassignedTutor._id) } })).status, 404);
  });

  test('5. Duplicate enrollment is rejected', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    const s = await createStudent(w.A._id, w.a1._id);
    await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s._id) } });
    const dup = await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s._id) } });
    assert.equal(dup.status, 409);
  });

  test('6. Duplicate tutor assignment is rejected', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    const tutor = await assignedTutor(w.A._id, w.a1._id);
    await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(tutor._id) } });
    const dup = await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(tutor._id) } });
    assert.equal(dup.status, 409);
  });

  test('7. Capacity limits cannot be bypassed through concurrent requests', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1', capacity: 1 })).body.data.batch.id;
    const [s1, s2] = await Promise.all([createStudent(w.A._id, w.a1._id), createStudent(w.A._id, w.a1._id)]);
    const [r1, r2] = await Promise.all([
      http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s1._id) } }),
      http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s2._id) } }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    const final = await Batch.findById(id).byTenant(w.A._id).lean();
    assert.equal(final.students.length, 1);
  });

  test('8. Unauthorized users cannot create, update, archive, enroll or assign', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    const s = await createStudent(w.A._id, w.a1._id);
    const tutor = await assignedTutor(w.A._id, w.a1._id);
    for (const who of ROLES_WITHOUT_BATCH_ACCESS) {
      assert.equal((await create(w[who], { branchId: String(w.a1._id), name: 'x', batchCode: 'X' })).status, 403, who);
      assert.equal((await http.patch(`/api/batches/${id}`, { as: w[who], body: { name: 'x' } })).status, 403, who);
      assert.equal((await http.post(`/api/batches/${id}/archive`, { as: w[who], body: {} })).status, 403, who);
      assert.equal((await http.post(`/api/batches/${id}/students`, { as: w[who], body: { studentId: String(s._id) } })).status, 403, who);
      assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w[who], body: { tutorId: String(tutor._id) } })).status, 403, who);
    }
  });

  test('9. Client-supplied tenant identifiers cannot override server-side scope', async () => {
    const res = await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' });
    assert.equal(res.status, 201);
    const stored = await Batch.findById(res.body.data.batch.id).byTenant(w.A._id).lean();
    assert.equal(String(stored.instituteId), String(w.A._id)); // instituteId is never read from the body (strictObject rejects it anyway)

    const spoofed = await http.post('/api/batches', { as: w.ownerA, body: { branchId: String(w.a1._id), name: 'x', batchCode: 'SP', instituteId: String(w.B._id) } });
    assert.equal(spoofed.status, 400); // strict body rejects the unknown key outright
  });

  test('10. Archived batches follow the approved lifecycle: read-only, no new students, no new tutors, cannot be re-archived', async () => {
    const id = (await create(w.ownerA, { branchId: String(w.a1._id), name: 'B1', batchCode: 'B1' })).body.data.batch.id;
    await http.post(`/api/batches/${id}/archive`, { as: w.ownerA, body: {} });

    const s = await createStudent(w.A._id, w.a1._id);
    const tutor = await assignedTutor(w.A._id, w.a1._id);
    assert.equal((await http.patch(`/api/batches/${id}`, { as: w.ownerA, body: { name: 'x' } })).status, 409);
    assert.equal((await http.post(`/api/batches/${id}/students`, { as: w.ownerA, body: { studentId: String(s._id) } })).status, 409);
    assert.equal((await http.post(`/api/batches/${id}/tutors`, { as: w.ownerA, body: { tutorId: String(tutor._id) } })).status, 409);
    assert.equal((await http.post(`/api/batches/${id}/archive`, { as: w.ownerA, body: {} })).status, 409);
    assert.equal((await get(`/${id}`, w.ownerA)).status, 200); // still readable
  });
});
