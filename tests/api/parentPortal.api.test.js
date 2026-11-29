// Module 15 Layer 1 — Parent Portal API (/api/parents/me) over real HTTP:
// strict PARENT-only role authorization, active Parent+User binding checks, self-service profile updates,
// multi-child guardian isolation, 404 probing protection, Batch/Tutor/AcademicSession integration with
// strict PII boundaries (no peer-student leakage, no tutor personal contact leakage), and honest comingSoon boundaries.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const {
  User, Parent, Student, StudentGuardian, Tutor, AcademicSession,
  createParent, createStudent, createGuardianLink, createPlan, provisionSubscription,
  createAcademicSession, createTutor, createTutorBranchAssignment,
} = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const ParentEvent = src('models/ParentEvent');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(User, Parent, Student, StudentGuardian, Tutor, TutorBranchAssignment, AcademicSession, Batch, ParentEvent);
  http = await api.start();
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  w = await build();
  const plan = await createPlan({ code: 'PORTAL_API' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
});

describe('Parent Portal authentication, RBAC & link state enforcement', () => {
  test('anonymous receives 401; non-parent roles (including admins, tutors, students, superAdmin) receive 403', async () => {
    const anon = await http.get('/api/parents/me');
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get('cache-control'), 'no-store');

    for (const who of ['ownerA', 'adminA1', 'tutorA1', 'studentA1', 'superAdmin']) {
      for (const [method, path, body] of [
        ['get', '/api/parents/me'],
        ['patch', '/api/parents/me', { phone: '9876543210' }],
        ['get', '/api/parents/me/children'],
      ]) {
        const res = await http[method](path, { as: w[who], body });
        assert.equal(res.status, 403, `${who} ${method} ${path}`);
      }
    }
  });

  test('unlinked, archived-parent, or inactive-user parent accounts cannot access portal endpoints', async () => {
    // 1. Authenticated PARENT user with no linked Parent record -> 403 PARENT_NOT_LINKED
    const unlinkedRes = await http.get('/api/parents/me', { as: w.parentA1 });
    assert.equal(unlinkedRes.status, 403);
    assert.equal(unlinkedRes.body.code, 'PARENT_NOT_LINKED');

    // 2. Linked then archived parent -> 403 PARENT_ARCHIVED
    const p = await createParent(w.A._id, { firstName: 'Meena', lastName: 'Rao', phone: '9811112222' });
    await http.post(`/api/parents/${p._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } });
    await http.post(`/api/parents/${p._id}/archive`, { as: w.ownerA, body: { reason: 'Graduated' } });

    const archivedRes = await http.get('/api/parents/me/children', { as: w.parentA1 });
    assert.equal(archivedRes.status, 403);
    assert.equal(archivedRes.body.code, 'PARENT_ARCHIVED');

    // 3. Inactive User -> 401 via auth middleware
    await User.updateOne({ _id: w.parentA1._id }, { $set: { status: 'inactive' } });
    const inactiveRes = await http.get('/api/parents/me', { as: w.parentA1 });
    assert.equal(inactiveRes.status, 401);
  });
});

describe('Self-service profile & multi-child academic views', () => {
  test('GET / PATCH /api/parents/me manages only permitted contact/language fields and records PARENT_UPDATED', async () => {
    const p = await createParent(w.A._id, {
      firstName: 'Anita',
      lastName: 'Kapoor',
      phone: '9876501111',
      email: 'anita.k@example.com',
      preferredLanguage: 'en',
    });
    await http.post(`/api/parents/${p._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } });

    const profileRes = await http.get('/api/parents/me', { as: w.parentA1 });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.headers.get('cache-control'), 'no-store');
    assert.equal(profileRes.body.data.parent.fullName, 'Anita Kapoor');
    assert.equal(profileRes.body.data.institute.name, 'Institute A');
    assert.deepEqual(profileRes.body.data.modulesStatus.attendance, { available: true, status: 'active' });

    // Strict validation: cannot rename self or alter status/linkedUserId/instituteId
    const forbiddenField = await http.patch('/api/parents/me', {
      as: w.parentA1,
      body: { firstName: 'Hacked' },
    });
    assert.equal(forbiddenField.status, 400);

    // Clearing both phone & email rejected (400)
    const clearedBoth = await http.patch('/api/parents/me', {
      as: w.parentA1,
      body: { phone: '', email: '' },
    });
    assert.equal(clearedBoth.status, 400);

    // Valid contact + language update
    const updatedRes = await http.patch('/api/parents/me', {
      as: w.parentA1,
      body: { alternatePhone: '+91 98765-99999', preferredLanguage: 'hi' },
    });
    assert.equal(updatedRes.status, 200);
    assert.equal(updatedRes.body.data.parent.alternatePhone, '9876599999');
    assert.equal(updatedRes.body.data.parent.preferredLanguage, 'hi');
    assert.equal(updatedRes.body.data.account.preferredLanguage, 'hi');

    const events = await ParentEvent.find({ parentId: p._id, type: 'PARENT_UPDATED' }).byTenant(w.A._id).lean();
    assert.equal(events.length, 1);
    assert.deepEqual(events[0].fields.sort(), ['alternatePhone', 'preferredLanguage']);
  });

  test('lists multi-child overview + child detail with Batch/Tutor/AcademicSession; hides peer students, tutor PII, and unlinked students (404)', async () => {
    const p = await createParent(w.A._id, { firstName: 'Vikram', lastName: 'Joshi', phone: '9822211100' });
    await http.post(`/api/parents/${p._id}/account-link`, { as: w.ownerA, body: { userId: String(w.parentA1._id) } });

    const child1 = await createStudent(w.A._id, w.a1._id, { firstName: 'Rohan', lastName: 'Joshi', admissionNumber: 'ADM-201', grade: 'Class 10', schoolName: 'DPS' });
    const child2 = await createStudent(w.A._id, w.a2._id, { firstName: 'Diya', lastName: 'Joshi', admissionNumber: 'ADM-202', grade: 'Class 8' });
    const unrelatedChildA = await createStudent(w.A._id, w.a1._id, { firstName: 'Peer', lastName: 'Student', admissionNumber: 'ADM-999' });
    const childB = await createStudent(w.B._id, w.b1._id, { firstName: 'Foreign', lastName: 'Child', admissionNumber: 'ADM-B1' });

    const rel1 = await createGuardianLink(w.A._id, child1._id, p._id, { relationshipType: 'FATHER', isPrimary: true, isEmergencyContact: true });
    await createGuardianLink(w.A._id, child2._id, p._id, { relationshipType: 'FATHER', isPrimary: false });

    const session = await createAcademicSession(w.A._id, {
      name: 'Academic Year 2026-27',
      sessionCode: 'AY-26-27',
      status: 'active',
      isCurrent: true,
    });
    assert.ok(session._id);

    const tutor = await createTutor(w.A._id, {
      firstName: 'Dr. Kavita',
      lastName: 'Sen',
      phone: '9999988888',
      email: 'kavita.private@example.com',
      internalNotes: 'Confidential HR note',
      qualificationSummary: 'PhD Physics',
      specialization: 'JEE Mechanics',
      expertiseSubjects: ['Physics'],
    });
    await createTutorBranchAssignment(w.A._id, tutor._id, w.a1._id);

    // Enroll BOTH child1 and unrelatedChildA in the same batch — unrelatedChildA must NEVER leak to Parent A1
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Morning Physics Batch',
      batchCode: 'PHY-M1',
      students: [{ studentId: child1._id }, { studentId: unrelatedChildA._id }],
      tutors: [{ tutorId: tutor._id }],
    });
    assert.ok(batch._id);

    // 1. Multi-child summary
    const listRes = await http.get('/api/parents/me/children', { as: w.parentA1 });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.currentSession.sessionCode, 'AY-26-27');
    assert.equal(listRes.body.data.children.length, 2);
    assert.equal(listRes.body.data.children[0].id, String(child1._id)); // primary first
    assert.equal(listRes.body.data.children[0].batches.length, 1);
    assert.equal(listRes.body.data.children[0].batches[0].batchCode, 'PHY-M1');
    assert.equal(listRes.body.data.children[0].batches[0].students, undefined); // peer roster never present

    // 2. Single child detail
    const detailRes = await http.get(`/api/parents/me/children/${child1._id}`, { as: w.parentA1 });
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.data.child.admissionNumber, 'ADM-201');
    assert.equal(detailRes.body.data.child.branch.code, 'MAIN');
    assert.equal(detailRes.body.data.batches.length, 1);
    assert.equal(detailRes.body.data.batches[0].students, undefined);
    const assignedTutor = detailRes.body.data.batches[0].tutors[0];
    assert.equal(assignedTutor.fullName, 'Dr. Kavita Sen');
    assert.equal(assignedTutor.qualificationSummary, 'PhD Physics');
    assert.equal(assignedTutor.phone, undefined);
    assert.equal(assignedTutor.email, undefined);
    assert.equal(assignedTutor.internalNotes, undefined);
    assert.deepEqual(detailRes.body.data.modulesStatus.assessments, { available: true, status: 'active' });
    assert.deepEqual(detailRes.body.data.modulesStatus.fees, { available: true, status: 'active' });

    // 3. Probing unlinked student in same institute OR student in Institute B returns 404 (not 403)
    assert.equal((await http.get(`/api/parents/me/children/${unrelatedChildA._id}`, { as: w.parentA1 })).status, 404);
    assert.equal((await http.get(`/api/parents/me/children/${childB._id}`, { as: w.parentA1 })).status, 404);

    // 4. Unlinking relationship revokes child visibility immediately
    await http.post(`/api/students/${child1._id}/guardians/${rel1._id}/unlink`, { as: w.ownerA, body: {} });
    assert.equal((await http.get(`/api/parents/me/children/${child1._id}`, { as: w.parentA1 })).status, 404);
    const afterUnlink = await http.get('/api/parents/me/children', { as: w.parentA1 });
    assert.equal(afterUnlink.body.data.children.length, 1);
    assert.equal(afterUnlink.body.data.children[0].id, String(child2._id));
  });
});
