// Module 10 / Sprint 04 — the guardian (parent-student relationship) service against a real MongoDB: linking,
// primary/emergency designation, updating, unlinking (history preserved, re-linking allowed), the two read
// endpoints, and the full authorization/scope matrix — the STUDENT is the scope anchor, not the parent.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, Parent, StudentGuardian, createStudent, createParent, createGuardianLink } = require('../helpers/factories');
const { src } = require('../helpers/server');

const ParentEvent = src('models/ParentEvent');
const { loadAccessContext } = src('authorization/accessContext');
const service = src('services/guardian.service');
const parentService = src('services/parent.service');

let w;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, Parent, StudentGuardian, ParentEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  access = {
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    ownerB: await loadAccessContext(w.ownerB, w.B._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id), // BRANCH_ADMIN -> a1 only
    adminA2: await loadAccessContext(w.adminA2, w.A._id), // BRANCH_ADMIN -> a2 only
    adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
    tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
    studentA1: await loadAccessContext(w.studentA1, w.A._id),
    parentA1: await loadAccessContext(w.parentA1, w.A._id),
  };
});

const code = (statusCode, errorCode) => (err) => err.statusCode === statusCode && err.errorCode === errorCode;
const eventsOf = (relationshipId) => ParentEvent.find({ relationshipId }).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean();

describe('linkParentToStudent', () => {
  test('an institute administrator links a parent to a student with a relationship type', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), {
      parentId: String(parent._id), relationshipType: 'MOTHER',
    });
    assert.equal(rel.relationshipType, 'MOTHER');
    assert.equal(rel.status, 'active');
    assert.deepEqual((await eventsOf(rel.id)).map((e) => e.type), ['GUARDIAN_LINKED']);
  });

  test('a branch administrator may only link guardians for students in their OWN granted branch', async () => {
    const studentA1 = await createStudent(w.A._id, w.a1._id);
    const studentA2 = await createStudent(w.A._id, w.a2._id);
    const parent = await createParent(w.A._id);
    await service.linkParentToStudent(access.adminA1, String(studentA1._id), { parentId: String(parent._id), relationshipType: 'FATHER' });
    await assert.rejects(
      () => service.linkParentToStudent(access.adminA1, String(studentA2._id), { parentId: String(parent._id), relationshipType: 'FATHER' }),
      code(404, 'NOT_FOUND')
    );
  });

  test('cross-institute: a sibling tenant\'s student or parent is 404, never linkable', async () => {
    const studentB = await createStudent(w.B._id, w.b1._id);
    const parentA = await createParent(w.A._id);
    await assert.rejects(() => service.linkParentToStudent(access.ownerA, String(studentB._id), { parentId: String(parentA._id), relationshipType: 'FATHER' }), code(404, 'NOT_FOUND'));

    const studentA = await createStudent(w.A._id, w.a1._id);
    const parentB = await createParent(w.B._id);
    await assert.rejects(() => service.linkParentToStudent(access.ownerA, String(studentA._id), { parentId: String(parentB._id), relationshipType: 'FATHER' }), code(404, 'NOT_FOUND'));
  });

  test('a duplicate ACTIVE link between the same student and parent is a 409, not a 500', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    await assert.rejects(
      () => service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'FATHER' }),
      code(409, 'DUPLICATE_RELATIONSHIP')
    );
  });

  test('a second ACTIVE primary guardian for the same student is a 409 naming the conflict', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const mother = await createParent(w.A._id);
    const father = await createParent(w.A._id);
    await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(mother._id), relationshipType: 'MOTHER', isPrimary: true });
    await assert.rejects(
      () => service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(father._id), relationshipType: 'FATHER', isPrimary: true }),
      code(409, 'PRIMARY_GUARDIAN_EXISTS')
    );
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(father._id), relationshipType: 'FATHER', isPrimary: false });
    assert.equal(rel.isPrimary, false);
  });

  test('an archived parent cannot be linked to a new student', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const created = await parentService.createParent(access.ownerA, { firstName: 'A', phone: '9876543210' });
    await parentService.archiveParent(access.ownerA, created.id, {});
    await assert.rejects(
      () => service.linkParentToStudent(access.ownerA, String(student._id), { parentId: created.id, relationshipType: 'FATHER' }),
      code(409, 'PARENT_ARCHIVED')
    );
  });

  test('refused to every role without parent.manage_relationships', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    for (const who of ['tutorA1', 'studentA1', 'parentA1']) {
      await assert.rejects(() => service.linkParentToStudent(access[who], String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' }), code(403, 'FORBIDDEN'), who);
    }
  });

  test('a branch administrator with NO branch grant cannot link a guardian for any student', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    await assert.rejects(() => service.linkParentToStudent(access.adminNoBranch, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' }), code(404, 'NOT_FOUND'));
  });
});

describe('updateGuardianRelationship', () => {
  test('promotes a guardian to primary and records PRIMARY_GUARDIAN_CHANGED', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    const updated = await service.updateGuardianRelationship(access.ownerA, String(student._id), rel.id, { isPrimary: true });
    assert.equal(updated.isPrimary, true);
    assert.deepEqual((await eventsOf(rel.id)).map((e) => e.type), ['GUARDIAN_LINKED', 'GUARDIAN_RELATIONSHIP_UPDATED', 'PRIMARY_GUARDIAN_CHANGED']);
  });

  test('promoting a second guardian to primary while one is already primary is a 409', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const mother = await createParent(w.A._id);
    const father = await createParent(w.A._id);
    await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(mother._id), relationshipType: 'MOTHER', isPrimary: true });
    const rel2 = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(father._id), relationshipType: 'FATHER' });
    await assert.rejects(() => service.updateGuardianRelationship(access.ownerA, String(student._id), rel2.id, { isPrimary: true }), code(409, 'PRIMARY_GUARDIAN_EXISTS'));
  });

  test('a relationship cannot be found/updated through the WRONG student id', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const otherStudent = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    await assert.rejects(() => service.updateGuardianRelationship(access.ownerA, String(otherStudent._id), rel.id, { isPrimary: true }), code(404, 'NOT_FOUND'));
  });
});

describe('unlinkParentFromStudent', () => {
  test('unlinking preserves history (status=unlinked, not deleted) and allows a fresh re-link', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    const unlinked = await service.unlinkParentFromStudent(access.ownerA, String(student._id), rel.id, { reason: 'moved away' });
    assert.equal(unlinked.status, 'unlinked');
    assert.ok(await StudentGuardian.findById(rel.id).byTenant(w.A._id), 'the row still exists');

    const relinked = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    assert.notEqual(relinked.id, rel.id);
    assert.deepEqual((await eventsOf(rel.id)).map((e) => e.type), ['GUARDIAN_LINKED', 'GUARDIAN_UNLINKED']);
  });

  test('unlinking twice is a 409, not a silent success', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await service.linkParentToStudent(access.ownerA, String(student._id), { parentId: String(parent._id), relationshipType: 'MOTHER' });
    await service.unlinkParentFromStudent(access.ownerA, String(student._id), rel.id, {});
    await assert.rejects(() => service.unlinkParentFromStudent(access.ownerA, String(student._id), rel.id, {}), code(409, 'RELATIONSHIP_UNLINKED'));
  });
});

describe('getStudentGuardians', () => {
  test('lists active guardians of a student, primary first, each with its parent (scope-respecting)', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const mother = await createParent(w.A._id, { firstName: 'Mom' });
    const father = await createParent(w.A._id, { firstName: 'Dad' });
    await createGuardianLink(w.A._id, student._id, father._id, { relationshipType: 'FATHER', isPrimary: false });
    await createGuardianLink(w.A._id, student._id, mother._id, { relationshipType: 'MOTHER', isPrimary: true });
    const list = await service.getStudentGuardians(access.ownerA, String(student._id));
    assert.equal(list.length, 2);
    assert.equal(list[0].parent.firstName, 'Mom', 'primary guardian sorted first');
  });

  test('a branch administrator without the student\'s branch sees nothing (404 on the student load)', async () => {
    const student = await createStudent(w.A._id, w.a2._id);
    const parent = await createParent(w.A._id);
    await createGuardianLink(w.A._id, student._id, parent._id);
    await assert.rejects(() => service.getStudentGuardians(access.adminA1, String(student._id)), code(404, 'NOT_FOUND'));
  });
});

describe('getParentStudents', () => {
  test('lists a parent\'s linked students, scoped to what the caller may see of EACH student', async () => {
    const parent = await createParent(w.A._id);
    const studentA1 = await createStudent(w.A._id, w.a1._id);
    const studentA2 = await createStudent(w.A._id, w.a2._id);
    await createGuardianLink(w.A._id, studentA1._id, parent._id, { relationshipType: 'MOTHER' });
    await createGuardianLink(w.A._id, studentA2._id, parent._id, { relationshipType: 'MOTHER' });

    const asOwner = await service.getParentStudents(access.ownerA, String(parent._id));
    assert.equal(asOwner.length, 2, 'institute-wide: sees both children');

    // adminA1 is granted ONLY a1 — the parent row itself is readable institute-wide, but the CHILD list must not
    // leak a1's child's sibling in a2 that adminA1 has no branch grant for.
    const asAdminA1 = await service.getParentStudents(access.adminA1, String(parent._id));
    assert.equal(asAdminA1.length, 1);
    assert.equal(asAdminA1[0].student.id, String(studentA1._id));
  });

  test('a parent of another institute is 404', async () => {
    const parent = await createParent(w.B._id);
    await assert.rejects(() => service.getParentStudents(access.ownerA, String(parent._id)), code(404, 'NOT_FOUND'));
  });
});
