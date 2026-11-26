// Module 10 / Sprint 02 — the Parent and StudentGuardian models against a real MongoDB: validation, tenant ownership,
// the advisory (non-unique) dedupe key, the database-level "one active link" and "one active primary guardian"
// constraints, cross-institute rejection, and the tenant guard.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, Parent, StudentGuardian, createStudent, createParent, createGuardianLink, createInstitute } = require('../helpers/factories');
const { src } = require('../helpers/server');

const { PARENT_STATUS } = src('models/Parent');
const { RELATIONSHIP_TYPES, GUARDIAN_LINK_STATUS } = src('models/StudentGuardian');
const { TenantScopeError } = src('utils/schema/tenantScope');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Parent, StudentGuardian, Student);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

describe('Parent model', () => {
  test('the minimum record: defaults, derived values, no account', async () => {
    const p = await Parent.create({ instituteId: w.A._id, firstName: 'Sunita', lastName: 'Sharma', phone: '9876543210' });
    assert.equal(p.status, PARENT_STATUS.ACTIVE);
    assert.equal(p.preferredLanguage, 'en');
    assert.equal(p.archivedAt, null);
    assert.ok(!('userId' in p.toObject()), 'a parent record is not an account');

    const stored = await Parent.findById(p._id).select('+searchTerms +dedupeKey').byTenant(w.A._id).lean();
    assert.ok(stored.searchTerms.includes('sunita'));
    assert.match(stored.dedupeKey, /^[0-9a-f]{64}$/);
  });

  test('a phone number or an e-mail is required — one is enough', async () => {
    await assert.rejects(Parent.create({ instituteId: w.A._id, firstName: 'NoContact' }));
    const p = await Parent.create({ instituteId: w.A._id, firstName: 'EmailOnly', email: 'e@example.test' });
    assert.equal(p.phone, '');
  });

  test('dedupeKey is ADVISORY ONLY: two parents with the same name + phone can both exist', async () => {
    await createParent(w.A._id, { firstName: 'Same', lastName: 'Name', phone: '9111111111' });
    const second = await createParent(w.A._id, { firstName: 'Same', lastName: 'Name', phone: '9111111111' });
    assert.ok(second._id, 'no unique index on dedupeKey blocked this');
  });

  test('a query without .byTenant() throws (the RLS-equivalent guard)', async () => {
    await createParent(w.A._id);
    await assert.rejects(() => Parent.find({}), (err) => err instanceof TenantScopeError);
  });

  test('a parent of institute A is invisible when queried under institute B\'s tenant', async () => {
    const p = await createParent(w.A._id);
    assert.equal(await Parent.findById(p._id).byTenant(w.B._id), null);
    assert.ok(await Parent.findById(p._id).byTenant(w.A._id));
  });
});

describe('StudentGuardian model', () => {
  const link = (overrides = {}) =>
    StudentGuardian.create({
      instituteId: w.A._id,
      studentId: w.a1Student ? w.a1Student._id : undefined,
      ...overrides,
    });

  test('a valid relationship, with its own id, independent of either party', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const rel = await createGuardianLink(w.A._id, student._id, parent._id, { relationshipType: 'MOTHER', isPrimary: true });
    assert.equal(rel.status, GUARDIAN_LINK_STATUS.ACTIVE);
    assert.equal(rel.isPrimary, true);
    assert.equal(rel.isEmergencyContact, false);
    assert.ok(!('firstName' in rel.toObject()), 'no student/parent profile data is duplicated onto the relationship');
  });

  test('relationshipType must be one of the controlled vocabulary', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    await assert.rejects(
      createGuardianLink(w.A._id, student._id, parent._id, { relationshipType: 'UNCLE' }),
      (err) => err.name === 'ValidationError'
    );
    for (const t of RELATIONSHIP_TYPES) {
      await StudentGuardian.deleteMany({}).unscoped();
      await createGuardianLink(w.A._id, student._id, parent._id, { relationshipType: t });
    }
  });

  test('the referenced student and parent must belong to the SAME institute as the relationship row', async () => {
    const studentA = await createStudent(w.A._id, w.a1._id);
    const parentB = await createParent(w.B._id);
    await assert.rejects(
      createGuardianLink(w.A._id, studentA._id, parentB._id),
      (err) => err.name === 'ValidationError' && Object.hasOwn(err.errors, 'parentId')
    );

    const studentB = await createStudent(w.B._id, w.b1._id);
    const parentA = await createParent(w.A._id);
    await assert.rejects(
      createGuardianLink(w.A._id, studentB._id, parentA._id),
      (err) => err.name === 'ValidationError' && Object.hasOwn(err.errors, 'studentId')
    );
  });

  test('DATABASE GUARANTEE: at most one ACTIVE relationship between the same student and parent', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    await createGuardianLink(w.A._id, student._id, parent._id);
    await assert.rejects(
      createGuardianLink(w.A._id, student._id, parent._id, { relationshipType: 'FATHER' }),
      (err) => err.code === 11000 && err.keyPattern && Object.hasOwn(err.keyPattern, 'parentId')
    );
  });

  test('re-linking after an UNLINK is allowed: an unlinked row does not block a new active one', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    const first = await createGuardianLink(w.A._id, student._id, parent._id);
    await StudentGuardian.updateOne({ _id: first._id }, { $set: { status: GUARDIAN_LINK_STATUS.UNLINKED, unlinkedAt: new Date() } }).byTenant(w.A._id);
    const second = await createGuardianLink(w.A._id, student._id, parent._id);
    assert.ok(second._id);
  });

  test('DATABASE GUARANTEE: at most one ACTIVE primary guardian per student', async () => {
    const student = await createStudent(w.A._id, w.a1._id);
    const parentMother = await createParent(w.A._id);
    const parentFather = await createParent(w.A._id);
    await createGuardianLink(w.A._id, student._id, parentMother._id, { relationshipType: 'MOTHER', isPrimary: true });
    await assert.rejects(
      createGuardianLink(w.A._id, student._id, parentFather._id, { relationshipType: 'FATHER', isPrimary: true }),
      (err) => err.code === 11000 && err.keyPattern && Object.hasOwn(err.keyPattern, 'isPrimary')
    );
    // a second NON-primary guardian for the same student is fine
    const second = await createGuardianLink(w.A._id, student._id, parentFather._id, { relationshipType: 'FATHER', isPrimary: false });
    assert.ok(second._id);
  });

  test('a different student may have its own primary guardian — the constraint is per student, not global', async () => {
    const s1 = await createStudent(w.A._id, w.a1._id);
    const s2 = await createStudent(w.A._id, w.a1._id);
    const parent = await createParent(w.A._id);
    await createGuardianLink(w.A._id, s1._id, parent._id, { isPrimary: true });
    const other = await createGuardianLink(w.A._id, s2._id, parent._id, { isPrimary: true });
    assert.ok(other._id, 'the same parent may be the primary guardian of two different students');
  });

  test('a query without .byTenant() throws', async () => {
    await assert.rejects(() => StudentGuardian.find({}), (err) => err instanceof TenantScopeError);
  });
});
