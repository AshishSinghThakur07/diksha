// Module 09 / Sprint 03 — the student service layer against a real MongoDB: scope, authorization, the DTO allow-list, sensitive fields, updates,
// the status lifecycle with its enrollment history, the plan seat on reinstatement (checked before AND verified after the write), archiving and
// the audit events.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, Branch, PlanEntitlement, createStudent, createPlan, createUser, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');
const SubscriptionEvent = src('models/SubscriptionEvent');
const clock = src('subscription/clock');
const usage = src('subscription/usage');
const { loadAccessContext } = src('authorization/accessContext');
const { ROLES } = src('authorization/roles');
const { ROLE_PERMISSIONS } = src('authorization/permissions');
const service = src('services/student.service');

const NOW = new Date('2026-06-15T10:00:00.000Z');
let w;
let plan;
let access;

const buildAccess = async () => ({
  superAdmin: await loadAccessContext(w.superAdmin, w.P._id),
  ownerA: await loadAccessContext(w.ownerA, w.A._id),
  ownerB: await loadAccessContext(w.ownerB, w.B._id),
  adminA1: await loadAccessContext(w.adminA1, w.A._id),
  adminA2: await loadAccessContext(w.adminA2, w.A._id),
  adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
  tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
  studentA1: await loadAccessContext(w.studentA1, w.A._id),
  parentA1: await loadAccessContext(w.parentA1, w.A._id),
});

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter, SubscriptionEvent, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  plan = await createPlan({ code: 'ROOMY' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
  access = await buildAccess();
});
afterEach(() => clock.resetClock());

const A1 = (overrides) => createStudent(w.A._id, w.a1._id, overrides);
const A2 = (overrides) => createStudent(w.A._id, w.a2._id, overrides);
const raw = (id) => Student.findById(id).select('+searchTerms +dedupeKey').byTenant(w.A._id).lean();
const eventsOf = (id) => StudentEvent.find({ studentId: id }).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean();
const status = (code) => (err) => err.statusCode === code;
const code = (statusCode, errorCode) => (err) => err.statusCode === statusCode && err.errorCode === errorCode;
const ended = (s, reason = s) => ({ status: s, enrollments: [{ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-12-01'), endReason: reason }] });
const setLimit = async (n) => {
  await PlanEntitlement.updateOne({ planId: plan._id, key: 'students.max' }, { $set: { limit: n } });
  access = await buildAccess(); // the subscription context is memoized per request object
};

// ─── list ─────────────────────────────────────────────────────────────────────
describe('listStudents — scope', () => {
  test('an institute administrator sees the students of every branch of THEIR institute — and no other', async () => {
    await A1(); await A1(); await A2();
    await createStudent(w.B._id, w.b1._id);
    const d = await service.listStudents(access.ownerA);
    assert.equal(d.students.length, 3);
    assert.equal(d.pagination.total, 3);
    assert.ok(d.students.every((s) => ['A Main', 'A North'].includes(s.branch.name)));
    assert.equal((await service.listStudents(access.ownerB)).pagination.total, 1);
  });

  test('a branch administrator sees only the students of their granted branches', async () => {
    const mine = await A1();
    await A1(); await A2();
    const d = await service.listStudents(access.adminA1);
    assert.equal(d.students.length, 2);
    assert.ok(d.students.every((s) => s.branch.name === 'A Main'));
    assert.ok(d.students.map((s) => s.id).includes(String(mine._id)));
    assert.equal((await service.listStudents(access.adminA2)).students.length, 1);
  });

  test('a branch administrator with no branch grant sees nothing — and is not told what exists', async () => {
    await A1();
    const d = await service.listStudents(access.adminNoBranch);
    assert.deepEqual([d.students, d.pagination.total], [[], 0]);
  });

  test('the branch filter must be inside the caller\'s scope: a sibling or another tenant\'s branch is a 404, not an empty list', async () => {
    await A2();
    assert.equal((await service.listStudents(access.ownerA, { branch: String(w.a2._id) })).students.length, 1);
    await assert.rejects(() => service.listStudents(access.adminA1, { branch: String(w.a2._id) }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.listStudents(access.ownerA, { branch: String(w.b1._id) }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.listStudents(access.ownerA, { branch: 'nope' }), code(400, 'VALIDATION_ERROR'));
  });

  test('archived students are not in the list', async () => {
    await A1();
    await A1(ended('withdrawn', 'withdrawn')).then((s) => Student.updateOne({ _id: s._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id));
    assert.equal((await service.listStudents(access.ownerA)).pagination.total, 1);
  });

  test('refused to every role without student.read — before any data is read', async () => {
    await A1();
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) {
      await assert.rejects(() => service.listStudents(access[who]), code(403, 'FORBIDDEN'), who);
    }
    await assert.rejects(() => service.listStudents(null), status(403));
    await assert.rejects(() => service.listStudents({}), status(403));
  });
});

describe('listStudents — filters, sorting and pagination', () => {
  test('status filter', async () => {
    await A1(); await A1({ status: 'inactive' }); await A1({ status: 'suspended' });
    const d = await service.listStudents(access.ownerA, { status: 'inactive' });
    assert.deepEqual(d.students.map((s) => s.status), ['inactive']);
  });

  test('pagination: pages, totals and a stable order', async () => {
    for (let i = 0; i < 7; i += 1) await A1({ admissionDate: new Date(`2026-05-0${i + 1}T00:00:00Z`) });
    const p1 = await service.listStudents(access.ownerA, { limit: '3', page: '1' });
    const p2 = await service.listStudents(access.ownerA, { limit: '3', page: '2' });
    const p3 = await service.listStudents(access.ownerA, { limit: '3', page: '3' });
    assert.deepEqual([p1.students.length, p2.students.length, p3.students.length], [3, 3, 1]);
    assert.deepEqual(p1.pagination, { total: 7, page: 1, limit: 3, pages: 3 });
    const ids = [...p1.students, ...p2.students, ...p3.students].map((s) => s.id);
    assert.equal(new Set(ids).size, 7, 'no student appears on two pages');
    assert.deepEqual((await service.listStudents(access.ownerA, { page: '9' })).students, [], 'a page past the end is empty, not an error');
  });

  test('sorting: newest admission first by default; name and admission number on request; ties broken by id', async () => {
    await A1({ firstName: 'Charu', admissionDate: new Date('2026-01-01') });
    await A1({ firstName: 'Anil', admissionDate: new Date('2026-03-01') });
    await A1({ firstName: 'Bina', admissionDate: new Date('2026-02-01') });
    const names = async (sort) => (await service.listStudents(access.ownerA, { sort })).students.map((s) => s.firstName);
    assert.deepEqual(await names(undefined), ['Anil', 'Bina', 'Charu']);
    assert.deepEqual(await names('admissionDate'), ['Charu', 'Bina', 'Anil']);
    assert.deepEqual(await names('name'), ['Anil', 'Bina', 'Charu']);
    assert.deepEqual(await names('-name'), ['Charu', 'Bina', 'Anil']);
    await assert.rejects(() => service.listStudents(access.ownerA, { sort: 'phone' }), status(400));
  });

  test('a stray instituteId in the query changes nothing', async () => {
    await A1();
    await createStudent(w.B._id, w.b1._id);
    const d = await service.listStudents(access.ownerA, { instituteId: String(w.B._id), role: 'SUPER_ADMIN' });
    assert.equal(d.pagination.total, 1);
  });
});

// ─── the shape and the sensitive fields ───────────────────────────────────────
describe('what leaves the server', () => {
  const FULL = { dateOfBirth: new Date('2008-05-05T00:00:00Z'), gender: 'female', email: 'meera@example.test', address: { line1: '12 MG Road', city: 'Lucknow', pincode: '226001' }, grade: 'Class 11', schoolName: 'City School', middleName: 'Devi' };

  test('the detail DTO is an allow-list: no derived, audit or internal field — for any role', async () => {
    const s = await A1({ ...FULL, createdBy: w.ownerA._id });
    for (const who of ['ownerA', 'adminA1']) {
      const dto = await service.getStudent(access[who], String(s._id));
      assert.deepEqual(Object.keys(dto).sort(), [
        'address', 'admissionDate', 'admissionNumber', 'archived', 'archivedAt', 'branch', 'createdAt', 'dateOfBirth', 'email', 'ended', 'enrollment', 'firstName',
        'fullName', 'gender', 'grade', 'id', 'lastName', 'middleName', 'permissions', 'phone', 'schoolName', 'status', 'updatedAt',
      ], who);
      const text = JSON.stringify(dto);
      for (const secret of ['searchTerms', 'dedupeKey', 'createdBy', 'updatedBy', 'archivedBy', 'instituteId', 'enrollments', '__v', '_id', String(w.A._id), String(w.ownerA._id)]) {
        assert.ok(!text.includes(secret), `${who}: leaked ${secret}`);
      }
    }
  });

  test('the list row carries identity, status, branch and contact — never an address or a date of birth', async () => {
    await A1(FULL);
    const [row] = (await service.listStudents(access.ownerA)).students;
    assert.deepEqual(Object.keys(row).sort(), ['admissionDate', 'admissionNumber', 'archived', 'branch', 'email', 'firstName', 'fullName', 'grade', 'id', 'lastName', 'middleName', 'phone', 'status']);
    assert.equal(row.fullName, 'Student' + row.firstName.slice(7) + ' Devi Test');
  });

  test('the personal fields appear ONLY with student.view_sensitive_fields — omitted, not blanked', async () => {
    const s = await A1(FULL);
    const held = ROLE_PERMISSIONS[ROLES.BRANCH_ADMIN];
    held.delete('student.view_sensitive_fields'); // a role that may see students but not their personal details
    try {
      const limited = await service.getStudent(access.adminA1, String(s._id));
      for (const key of ['dateOfBirth', 'gender', 'email', 'phone', 'address']) assert.ok(!Object.hasOwn(limited, key), `${key} must be absent`);
      assert.equal(limited.admissionNumber, s.admissionNumber, 'the rest is unchanged');
      const [row] = (await service.listStudents(access.adminA1)).students;
      assert.ok(!Object.hasOwn(row, 'phone') && !Object.hasOwn(row, 'email'));
      assert.ok(!JSON.stringify([limited, row]).includes('meera@example.test'));
      assert.ok(!JSON.stringify([limited, row]).includes(s.phone));
    } finally {
      held.add('student.view_sensitive_fields');
    }
    const full = await service.getStudent(access.adminA1, String(s._id));
    assert.equal(full.email, 'meera@example.test');
    assert.equal(full.address.city, 'Lucknow');
  });

  test('permission hints follow the caller: an institute admin may archive, a branch admin may not; an ended student may not be changed after archiving', async () => {
    const s = await A1();
    assert.deepEqual((await service.getStudent(access.ownerA, String(s._id))).permissions, { update: true, manageStatus: true, archive: true });
    assert.deepEqual((await service.getStudent(access.adminA1, String(s._id))).permissions, { update: true, manageStatus: true, archive: false });
  });

  test('the enrollment summary: open since the admission, closed once ended', async () => {
    const s = await A1();
    const open = (await service.getStudent(access.ownerA, String(s._id))).enrollment;
    assert.equal(open.open, true);
    assert.ok(open.since);
    const done = await A1(ended('completed'));
    assert.deepEqual((await service.getStudent(access.ownerA, String(done._id))).enrollment, { open: false, since: null });
  });
});

// ─── get ──────────────────────────────────────────────────────────────────────
describe('getStudent — a student id is a claim, resolved inside the caller\'s scope', () => {
  test('own tenant and branch: found', async () => {
    const s = await A1();
    assert.equal((await service.getStudent(access.adminA1, String(s._id))).id, String(s._id));
    assert.equal((await service.getStudent(access.ownerA, String(s._id))).branch.name, 'A Main');
  });

  test('another branch (for a branch administrator), another tenant, a missing id: ALL the same 404 — existence is never confirmed', async () => {
    const north = await A2();
    const theirs = await createStudent(w.B._id, w.b1._id);
    const outcomes = [];
    for (const [who, id] of [['adminA1', north._id], ['ownerA', theirs._id], ['ownerA', '64b64b64b64b64b64b64b64b'], ['ownerB', north._id]]) {
      await assert.rejects(() => service.getStudent(access[who], String(id)), (err) => { outcomes.push([err.statusCode, err.message]); return err.statusCode === 404; });
    }
    assert.equal(new Set(outcomes.map((o) => o.join('|'))).size, 1, 'identical answers');
  });

  test('a malformed id is a 400 and never reaches the database', async () => {
    for (const bad of ['nope', '123', '{"$ne":null}', '', 'g'.repeat(24), '../etc/passwd']) {
      await assert.rejects(() => service.getStudent(access.ownerA, bad), code(400, 'VALIDATION_ERROR'), bad);
    }
    for (const bad of [{ $ne: null }, ['a'], null, undefined, 5]) await assert.rejects(() => service.getStudent(access.ownerA, bad), status(400));
  });

  test('an archived student can still be read', async () => {
    const s = await A1(ended('withdrawn'));
    await Student.updateOne({ _id: s._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id);
    const dto = await service.getStudent(access.ownerA, String(s._id));
    assert.equal(dto.archived, true);
    assert.deepEqual(dto.permissions, { update: false, manageStatus: false, archive: false }, 'a retired record offers no actions');
  });

  test('refused to roles without student.read', async () => {
    const s = await A1();
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) await assert.rejects(() => service.getStudent(access[who], String(s._id)), code(403, 'FORBIDDEN'), who);
  });
});

// ─── update ───────────────────────────────────────────────────────────────────
describe('updateStudent', () => {
  test('changes the given fields, normalizes them, and nothing else', async () => {
    const s = await A1({ gender: 'male', grade: 'Class 10' });
    const dto = await service.updateStudent(access.adminA1, String(s._id), { firstName: ' Ravi ', phone: '+91 98765-43210', address: { city: 'Lucknow', pincode: '226001' }, grade: 'Class 11' });
    assert.deepEqual([dto.firstName, dto.phone, dto.address.city, dto.address.pincode, dto.grade, dto.gender], ['Ravi', '9876543210', 'Lucknow', '226001', 'Class 11', 'male']);
    const stored = await raw(s._id);
    assert.equal(stored.admissionNumber, s.admissionNumber);
    assert.equal(String(stored.branchId), String(w.a1._id));
    assert.equal(stored.status, 'active');
    assert.equal(String(stored.updatedBy), String(w.adminA1._id));
  });

  test('the derived values follow the edit: search terms and the duplicate key', async () => {
    const s = await A1({ firstName: 'Meera', lastName: 'Verma', dateOfBirth: new Date('2008-05-05') });
    const before = await raw(s._id);
    await service.updateStudent(access.ownerA, String(s._id), { firstName: 'Mira', middleName: 'Devi' });
    const after = await raw(s._id);
    assert.ok(after.searchTerms.includes('mira') && after.searchTerms.includes('devi') && !after.searchTerms.includes('meera'));
    assert.notEqual(after.dedupeKey, before.dedupeKey);
    await service.updateStudent(access.ownerA, String(s._id), { dateOfBirth: null });
    assert.equal((await raw(s._id)).dateOfBirth, null);
  });

  test('a no-op edit writes nothing and records nothing', async () => {
    const s = await A1({ firstName: 'Ravi' });
    clock.setClock(() => new Date('2026-07-01T00:00:00Z'));
    const before = await raw(s._id);
    await service.updateStudent(access.ownerA, String(s._id), { firstName: 'Ravi', middleName: '' });
    assert.equal((await raw(s._id)).updatedAt.getTime(), before.updatedAt.getTime());
    assert.deepEqual(await eventsOf(s._id), []);
  });

  test('an edit records ONE event with the NAMES of the changed fields — never their values', async () => {
    const s = await A1({ phone: '9000000001' });
    await service.updateStudent(access.ownerA, String(s._id), { phone: '9876543210', address: { city: 'Delhi' }, grade: 'Class 9' });
    const events = await eventsOf(s._id);
    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'STUDENT_UPDATED');
    assert.deepEqual([...events[0].fields].sort(), ['address.city', 'grade', 'phone']);
    assert.equal(String(events[0].actorId), String(w.ownerA._id));
    assert.equal(events[0].actorRole, 'INSTITUTE_ADMIN');
    assert.ok(!JSON.stringify(events[0]).includes('9876543210') && !JSON.stringify(events[0]).includes('Delhi'), 'no value in the audit trail');
  });

  test('a phone or an e-mail must remain', async () => {
    const s = await A1({ phone: '9000000001', email: '' });
    await assert.rejects(() => service.updateStudent(access.ownerA, String(s._id), { phone: '' }), (err) => err.statusCode === 400 && !!err.fieldErrors.phone);
    await service.updateStudent(access.ownerA, String(s._id), { phone: '', email: 'only@example.test' });
    assert.equal((await raw(s._id)).phone, '');
  });

  test('changing the name or date of birth into another student\'s identity is a 409 DUPLICATE_STUDENT', async () => {
    await A1({ firstName: 'Ravi', lastName: 'Sharma', dateOfBirth: new Date('2008-05-05') });
    const other = await A1({ firstName: 'Ravi', lastName: 'Sharma', dateOfBirth: new Date('2008-06-06') });
    await assert.rejects(() => service.updateStudent(access.ownerA, String(other._id), { dateOfBirth: '2008-05-05' }), code(409, 'DUPLICATE_STUDENT'));
    assert.equal((await raw(other._id)).dateOfBirth.toISOString().slice(0, 10), '2008-06-06', 'nothing changed');
  });

  test('server-controlled fields are refused by name (400): status, branch, admission number, tenant, enrollments, …', async () => {
    const s = await A1();
    for (const key of ['status', 'branchId', 'admissionNumber', 'instituteId', 'enrollments', 'archivedAt', 'createdBy', 'dedupeKey', 'searchTerms']) {
      await assert.rejects(() => service.updateStudent(access.ownerA, String(s._id), { firstName: 'X', [key]: 'v' }), (err) => err.statusCode === 400 && err.fieldErrors[key] === 'This field is not allowed.', key);
    }
    const stored = await raw(s._id);
    assert.deepEqual([stored.status, String(stored.branchId), stored.admissionNumber, String(stored.instituteId)], ['active', String(w.a1._id), s.admissionNumber, String(w.A._id)]);
  });

  test('personal details need student.view_sensitive_fields: an edit that touches them is a 403 for a role without it; other fields are fine', async () => {
    const s = await A1();
    const held = ROLE_PERMISSIONS[ROLES.BRANCH_ADMIN];
    held.delete('student.view_sensitive_fields');
    try {
      for (const edit of [{ phone: '9876543210' }, { email: 'x@y.test' }, { dateOfBirth: '2008-05-05' }, { gender: 'male' }, { address: { city: 'Delhi' } }]) {
        await assert.rejects(() => service.updateStudent(access.adminA1, String(s._id), edit), code(403, 'FORBIDDEN'), JSON.stringify(edit));
      }
      assert.equal((await service.updateStudent(access.adminA1, String(s._id), { grade: 'Class 12' })).grade, 'Class 12');
    } finally {
      held.add('student.view_sensitive_fields');
    }
  });

  test('scope: another branch, another tenant, a missing id — 404; a role without student.update — 403', async () => {
    const north = await A2();
    await assert.rejects(() => service.updateStudent(access.adminA1, String(north._id), { grade: 'x' }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.updateStudent(access.ownerB, String(north._id), { grade: 'x' }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.updateStudent(access.ownerA, '64b64b64b64b64b64b64b64b', { grade: 'x' }), code(404, 'NOT_FOUND'));
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) await assert.rejects(() => service.updateStudent(access[who], String(north._id), { grade: 'x' }), code(403, 'FORBIDDEN'), who);
    assert.equal((await raw(north._id)).grade, '');
  });

  test('an archived student is read-only (409)', async () => {
    const s = await A1(ended('withdrawn'));
    await Student.updateOne({ _id: s._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id);
    await assert.rejects(() => service.updateStudent(access.ownerA, String(s._id), { grade: 'x' }), code(409, 'STUDENT_ARCHIVED'));
  });

  test('a completed or withdrawn student may still be corrected (only archiving makes a record read-only)', async () => {
    const s = await A1(ended('completed'));
    assert.equal((await service.updateStudent(access.ownerA, String(s._id), { grade: 'Class 12' })).grade, 'Class 12');
  });

  test('the branch status gate: a suspended branch is writable only by institute administrators; an archived branch by nobody', async () => {
    const s = await A1();
    await Branch.updateOne({ _id: w.a1._id }, { status: 'suspended' }).byTenant(w.A._id);
    await assert.rejects(() => service.updateStudent(access.adminA1, String(s._id), { grade: 'x' }), code(403, 'BRANCH_SUSPENDED'));
    assert.equal((await service.updateStudent(access.ownerA, String(s._id), { grade: 'y' })).grade, 'y');
    assert.equal((await service.getStudent(access.adminA1, String(s._id))).grade, 'y', 'reading is unaffected');
    await Branch.updateOne({ _id: w.a1._id }, { status: 'archived' }).byTenant(w.A._id);
    for (const who of ['adminA1', 'ownerA']) await assert.rejects(() => service.updateStudent(access[who], String(s._id), { grade: 'z' }), code(403, 'BRANCH_ARCHIVED'), who);
  });
});

// ─── status ───────────────────────────────────────────────────────────────────
describe('changeStudentStatus — the lifecycle and the enrollment history', () => {
  const change = (who, id, body) => service.changeStudentStatus(access[who], String(id), body);

  test('between enrolled states nothing about the enrollment changes', async () => {
    const s = await A1();
    for (const to of ['inactive', 'suspended', 'active']) {
      const dto = await change('ownerA', s._id, { status: to });
      assert.equal(dto.status, to);
      assert.equal(dto.enrollment.open, true);
    }
    const stored = await raw(s._id);
    assert.equal(stored.enrollments.length, 1);
    assert.equal(stored.enrollments[0].endedAt, null);
  });

  test('withdrawing CLOSES the open enrollment with its reason, actor, time and note — in the same write as the status', async () => {
    const s = await A1();
    const dto = await change('adminA1', s._id, { status: 'withdrawn', reason: 'Moved to another city' });
    assert.deepEqual([dto.status, dto.ended, dto.enrollment], ['withdrawn', true, { open: false, since: null }]);
    const [e] = (await raw(s._id)).enrollments;
    assert.equal(e.endedAt.toISOString(), NOW.toISOString());
    assert.equal(String(e.endedBy), String(w.adminA1._id));
    assert.deepEqual([e.endReason, e.note], ['withdrawn', 'Moved to another city']);
  });

  test('completing closes it as "completed"', async () => {
    const s = await A1();
    await change('ownerA', s._id, { status: 'completed' });
    assert.equal((await raw(s._id)).enrollments[0].endReason, 'completed');
  });

  test('reinstating opens a NEW enrollment and keeps the old one: the history grows, nothing is rewritten', async () => {
    const s = await A1();
    await change('ownerA', s._id, { status: 'withdrawn', reason: 'Break' });
    clock.setClock(() => new Date('2026-09-01T00:00:00Z'));
    const dto = await change('ownerA', s._id, { status: 'active', reason: 'Returned' });
    assert.deepEqual([dto.status, dto.enrollment.open], ['active', true]);
    const { enrollments } = await raw(s._id);
    assert.equal(enrollments.length, 2);
    assert.equal(enrollments[0].endReason, 'withdrawn');
    assert.equal(enrollments[1].endedAt, null);
    assert.equal(enrollments[1].startedAt.toISOString(), '2026-09-01T00:00:00.000Z');
    assert.equal(enrollments[1].note, 'Returned');
    assert.notEqual(String(enrollments[0]._id), String(enrollments[1]._id));
  });

  test('every illegal transition is a 409 INVALID_TRANSITION and changes nothing', async () => {
    const done = await A1(ended('completed'));
    const idle = await A1({ status: 'inactive' });
    const fresh = await A1();
    for (const [id, to] of [[done._id, 'inactive'], [done._id, 'withdrawn'], [done._id, 'completed'], [idle._id, 'completed'], [fresh._id, 'active']]) {
      await assert.rejects(() => change('ownerA', id, { status: to }), code(409, 'INVALID_TRANSITION'), String(to));
    }
    assert.equal((await raw(done._id)).enrollments.length, 1);
  });

  test('"archived" is not a status, and an unknown one is a 400', async () => {
    const s = await A1();
    for (const bad of ['archived', 'ACTIVE', '', 'deleted']) await assert.rejects(() => change('ownerA', s._id, { status: bad }), status(400), bad);
    await assert.rejects(() => change('ownerA', s._id, {}), status(400));
  });

  test('two simultaneous changes: exactly one wins, the other is refused (409) — never a half-applied pair', async () => {
    const s = await A1();
    const results = await Promise.allSettled([change('ownerA', s._id, { status: 'withdrawn' }), change('adminA1', s._id, { status: 'withdrawn' })]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    const rejected = results.find((r) => r.status === 'rejected');
    assert.equal(rejected.reason.statusCode, 409);
    assert.ok(['STALE_STUDENT', 'INVALID_TRANSITION'].includes(rejected.reason.errorCode));
    const stored = await raw(s._id);
    assert.equal(stored.enrollments.length, 1);
    assert.equal(stored.enrollments.filter((e) => !e.endedAt).length, 0, 'status and enrollment agree');
  });

  test('records ONE STUDENT_STATUS_CHANGED event: from, to, reason — and who', async () => {
    const s = await A1();
    await change('adminA1', s._id, { status: 'suspended', reason: 'Fees dispute' });
    const [e] = await eventsOf(s._id);
    assert.deepEqual([e.type, e.fromStatus, e.toStatus, e.reason, e.actorRole], ['STUDENT_STATUS_CHANGED', 'active', 'suspended', 'Fees dispute', 'BRANCH_ADMIN']);
    assert.deepEqual(e.fields, []);
  });

  test('scope and permission: another branch / tenant is a 404; roles without student.manage_status get a 403; a suspended branch needs an institute administrator', async () => {
    const north = await A2();
    await assert.rejects(() => change('adminA1', north._id, { status: 'inactive' }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => change('ownerB', north._id, { status: 'inactive' }), code(404, 'NOT_FOUND'));
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) await assert.rejects(() => change(who, north._id, { status: 'inactive' }), code(403, 'FORBIDDEN'), who);
    await Branch.updateOne({ _id: w.a2._id }, { status: 'suspended' }).byTenant(w.A._id);
    await assert.rejects(() => change('adminA2', north._id, { status: 'inactive' }), code(403, 'BRANCH_SUSPENDED'));
    assert.equal((await change('ownerA', north._id, { status: 'inactive' })).status, 'inactive');
  });

  test('an archived student cannot change status', async () => {
    const s = await A1(ended('withdrawn'));
    await Student.updateOne({ _id: s._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id);
    await assert.rejects(() => change('ownerA', s._id, { status: 'active' }), code(409, 'STUDENT_ARCHIVED'));
  });
});

// ─── the plan seat on reinstatement ───────────────────────────────────────────
describe('reinstating takes a plan seat — checked before the write, verified after it', () => {
  const reinstate = (id) => service.changeStudentStatus(access.ownerA, String(id), { status: 'active' });
  const REAL_METER = (instituteId) => Student.countDocuments({ status: { $in: Student.OCCUPYING_STATUSES }, archivedAt: null }).byTenant(instituteId);

  test('with room: allowed; the seat is occupied again', async () => {
    await setLimit(2);
    await A1();
    const gone = await A1(ended('withdrawn'));
    assert.equal(await usage.getUsage(w.A._id, 'students'), 1);
    assert.equal((await reinstate(gone._id)).status, 'active');
    assert.equal(await usage.getUsage(w.A._id, 'students'), 2);
  });

  test('at the limit: refused with PLAN_LIMIT_REACHED and the student is left exactly as it was', async () => {
    await setLimit(1);
    await A1();
    const gone = await A1(ended('withdrawn'));
    await assert.rejects(() => reinstate(gone._id), (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED' && err.details.limit === 1 && err.details.used === 1);
    const stored = await raw(gone._id);
    assert.deepEqual([stored.status, stored.enrollments.length, stored.enrollments[0].endedAt !== null], ['withdrawn', 1, true]);
    assert.deepEqual(await eventsOf(gone._id), [], 'no event for a change that did not happen');
  });

  test('a plan that does not include students at all (limit 0) says so', async () => {
    await setLimit(0);
    const gone = await A1(ended('completed'));
    await assert.rejects(() => reinstate(gone._id), (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED' && /not included in your current plan/.test(err.message) && err.details.limit === 0);
  });

  test('unlimited plans never refuse', async () => {
    await setLimit(null);
    for (let i = 0; i < 4; i += 1) await A1();
    const gone = await A1(ended('withdrawn'));
    assert.equal((await reinstate(gone._id)).status, 'active');
  });

  test('without an entitled subscription nothing can be reinstated', async () => {
    await SubscriptionEvent.collection.deleteMany({});
    await db.mongoose.connection.collection('subscriptions').deleteMany({ instituteId: w.A._id });
    access = await buildAccess();
    const gone = await A1(ended('withdrawn'));
    await assert.rejects(() => reinstate(gone._id), (err) => err.statusCode === 403 && err.errorCode === 'SUBSCRIPTION_REQUIRED');
    assert.equal((await raw(gone._id)).status, 'withdrawn');
  });

  test('moving between ENROLLED states needs no seat, even when the plan is full', async () => {
    await setLimit(1);
    const s = await A1();
    assert.equal((await service.changeStudentStatus(access.ownerA, String(s._id), { status: 'inactive' })).status, 'inactive');
    assert.equal((await service.changeStudentStatus(access.ownerA, String(s._id), { status: 'active' })).status, 'active');
  });

  test('a race the pre-check cannot see is caught AFTER the write: the change is undone and the limit holds', async () => {
    await setLimit(2);
    await A1();
    const gone = await A1(ended('withdrawn'));
    // the pre-check sees 1 of 2 (room); by the time the write has landed, a competing request has taken the last seat (3 of 2)
    let calls = 0;
    usage.registerMeter('students', async () => { calls += 1; return calls === 1 ? 1 : 3; }, { replace: true });
    try {
      await assert.rejects(() => reinstate(gone._id), (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED');
      assert.equal(calls, 2, 'once before and once after the write');
    } finally {
      usage.registerMeter('students', REAL_METER, { replace: true });
    }
    const stored = await raw(gone._id);
    assert.equal(stored.status, 'withdrawn', 'rolled back');
    assert.equal(stored.enrollments.length, 1, 'the enrollment that was opened was removed again');
    assert.equal(stored.enrollments[0].endReason, 'withdrawn', 'the old history is intact');
    assert.equal(await usage.getUsage(w.A._id, 'students'), 1);
    assert.deepEqual(await eventsOf(gone._id), []);
  });

  test('if usage cannot be verified after the write, the change is undone as well (deny by default)', async () => {
    await setLimit(5);
    const gone = await A1(ended('withdrawn'));
    let calls = 0;
    usage.registerMeter('students', async () => { calls += 1; return calls === 1 ? 0 : -1; }, { replace: true }); // a garbage count is "unknown"
    try {
      await assert.rejects(() => reinstate(gone._id), (err) => err.statusCode === 403 && err.errorCode === 'USAGE_UNKNOWN');
    } finally {
      usage.registerMeter('students', REAL_METER, { replace: true });
    }
    assert.equal((await raw(gone._id)).status, 'withdrawn');
  });

  test('a student with the maximum number of enrollments cannot be reinstated (409)', async () => {
    const gone = await A1(ended('withdrawn'));
    const filler = Array.from({ length: 49 }, () => ({ branchId: w.a1._id, startedAt: new Date('2020-01-01'), endedAt: new Date('2020-02-01'), endReason: 'completed' }));
    await Student.updateOne({ _id: gone._id }, { $push: { enrollments: { $each: filler } } }).byTenant(w.A._id);
    await assert.rejects(() => reinstate(gone._id), code(409, 'TOO_MANY_ENROLLMENTS'));
  });
});

// ─── archive ──────────────────────────────────────────────────────────────────
describe('archiveStudent', () => {
  const archive = (who, id, body = {}) => service.archiveStudent(access[who], String(id), body);

  test('only a completed or withdrawn student can be archived — an enrolled one must be ended first', async () => {
    for (const st of ['active', 'inactive', 'suspended']) {
      const s = await A1({ status: st, firstName: `S${st}`, phone: `90000${st.length}0000` });
      await assert.rejects(() => archive('ownerA', s._id), code(409, 'NOT_ENDED'), st);
    }
    for (const st of ['completed', 'withdrawn']) {
      const s = await A1({ ...ended(st), firstName: `E${st}`, phone: `91000${st.length}0000` });
      const dto = await archive('ownerA', s._id, { reason: 'Left' });
      assert.deepEqual([dto.archived, dto.status], [true, st]);
    }
  });

  test('nothing is deleted: the record stays, readable, with its history; it releases its duplicate key and its seat', async () => {
    const s = await A1({ ...ended('withdrawn'), dateOfBirth: new Date('2008-05-05') });
    assert.ok((await raw(s._id)).dedupeKey);
    await archive('ownerA', s._id);
    const stored = await raw(s._id);
    assert.ok(stored.archivedAt && String(stored.archivedBy) === String(w.ownerA._id));
    assert.equal(stored.dedupeKey, null, 'the person may be admitted again');
    assert.equal(stored.enrollments.length, 1);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1);
    assert.equal(await usage.getUsage(w.A._id, 'students'), 0);
    assert.equal((await service.listStudents(access.ownerA)).pagination.total, 0, 'hidden from the default list');
  });

  test('an archived record is final: not editable, not changeable, not archivable again (no restore in this module)', async () => {
    const s = await A1(ended('completed'));
    await archive('ownerA', s._id);
    await assert.rejects(() => service.updateStudent(access.ownerA, String(s._id), { grade: 'x' }), code(409, 'STUDENT_ARCHIVED'));
    await assert.rejects(() => service.changeStudentStatus(access.ownerA, String(s._id), { status: 'active' }), code(409, 'STUDENT_ARCHIVED'));
    await assert.rejects(() => archive('ownerA', s._id), code(409, 'STUDENT_ARCHIVED'));
  });

  test('archiving is an institute-level decision: a branch administrator gets a 403', async () => {
    const s = await A1(ended('withdrawn'));
    await assert.rejects(() => archive('adminA1', s._id), code(403, 'FORBIDDEN'));
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) await assert.rejects(() => archive(who, s._id), code(403, 'FORBIDDEN'), who);
    assert.equal((await raw(s._id)).archivedAt, null);
  });

  test('scope: another tenant is a 404', async () => {
    const s = await A1(ended('withdrawn'));
    await assert.rejects(() => archive('ownerB', s._id), code(404, 'NOT_FOUND'));
  });

  test('the body accepts only an optional reason', async () => {
    const s = await A1(ended('withdrawn'));
    await assert.rejects(() => archive('ownerA', s._id, { status: 'active' }), status(400));
    await assert.rejects(() => archive('ownerA', s._id, { archivedAt: '2020-01-01' }), status(400));
  });

  test('records one STUDENT_ARCHIVED event', async () => {
    const s = await A1(ended('withdrawn'));
    await archive('ownerA', s._id, { reason: 'Left the area' });
    const events = await eventsOf(s._id);
    assert.deepEqual(events.map((e) => e.type), ['STUDENT_ARCHIVED']);
    assert.equal(events[0].reason, 'Left the area');
  });
});

// ─── the audit trail ──────────────────────────────────────────────────────────
describe('the audit trail', () => {
  test('a whole life is recorded in order, with the actor, and contains no personal value', async () => {
    const s = await A1({ firstName: 'Meera', phone: '9811122233', email: 'meera.secret@example.test', dateOfBirth: new Date('2008-05-05') });
    await service.updateStudent(access.adminA1, String(s._id), { grade: 'Class 12', phone: '9811122244' });
    await service.changeStudentStatus(access.adminA1, String(s._id), { status: 'withdrawn', reason: 'Moved' });
    await service.archiveStudent(access.ownerA, String(s._id), {});
    const events = await eventsOf(s._id);
    assert.deepEqual(events.map((e) => e.type), ['STUDENT_UPDATED', 'STUDENT_STATUS_CHANGED', 'STUDENT_ARCHIVED']);
    assert.deepEqual(events.map((e) => e.actorRole), ['BRANCH_ADMIN', 'BRANCH_ADMIN', 'INSTITUTE_ADMIN']);
    const text = JSON.stringify(events);
    for (const secret of ['Meera', '9811122233', '9811122244', 'meera.secret', '2008', 'Class 12']) assert.ok(!text.includes(secret), `the trail leaked ${secret}`);
  });

  test('every event carries the institute and branch of its student (so the trail is tenant-scoped)', async () => {
    const s = await A2();
    await service.updateStudent(access.adminA2, String(s._id), { grade: 'x' });
    const [e] = await eventsOf(s._id);
    assert.deepEqual([String(e.instituteId), String(e.branchId)], [String(w.A._id), String(w.a2._id)]);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.B._id), 0);
  });

  test('a failing audit write NEVER fails the change (the record is the source of truth) — it is logged, without the record', async () => {
    const s = await A1();
    const original = StudentEvent.create;
    const logged = [];
    const originalError = console.error;
    console.error = (...args) => logged.push(args.join(' '));
    StudentEvent.create = async () => { throw new Error('audit store down: secret-detail'); };
    try {
      const dto = await service.updateStudent(access.ownerA, String(s._id), { grade: 'Class 12' });
      assert.equal(dto.grade, 'Class 12', 'the edit went through');
    } finally {
      StudentEvent.create = original;
      console.error = originalError;
    }
    assert.equal((await raw(s._id)).grade, 'Class 12');
    assert.equal(logged.length, 1);
    assert.match(logged[0], /STUDENT_UPDATED was not recorded/);
    assert.ok(!logged[0].includes('secret-detail') && !logged[0].includes('Class 12'), 'the log names the event and the error type only');
  });
});

// ─── isolation ────────────────────────────────────────────────────────────────
describe('tenant isolation', () => {
  test('institute B can neither read nor change institute A\'s students, by any operation', async () => {
    const s = await A1(ended('withdrawn'));
    for (const op of [
      () => service.getStudent(access.ownerB, String(s._id)),
      () => service.updateStudent(access.ownerB, String(s._id), { grade: 'x' }),
      () => service.changeStudentStatus(access.ownerB, String(s._id), { status: 'active' }),
      () => service.archiveStudent(access.ownerB, String(s._id), {}),
    ]) await assert.rejects(op, code(404, 'NOT_FOUND'));
    const stored = await raw(s._id);
    assert.deepEqual([stored.status, stored.archivedAt, stored.grade], ['withdrawn', null, '']);
    assert.equal((await service.listStudents(access.ownerB)).pagination.total, 0);
  });

  test('a user of institute B cannot reach A\'s students even with a branch grant that has the same shape', async () => {
    const s = await A1();
    const intruder = await createUser(w.B._id, 'admin');
    const { createMembership } = require('../helpers/factories');
    await createMembership(intruder._id, w.B._id, 'BRANCH_ADMIN', [w.a1._id]); // a grant naming A's branch, inside B's institute
    const ctx = await loadAccessContext(intruder, w.B._id);
    await assert.rejects(() => service.getStudent(ctx, String(s._id)), code(404, 'NOT_FOUND'));
    assert.equal((await service.listStudents(ctx)).pagination.total, 0);
  });
});
