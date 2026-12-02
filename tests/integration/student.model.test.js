// Module 09 / Sprint 02 — the Student model against a real MongoDB: validation, tenant and branch ownership, admission-number uniqueness
// enforced by the DATABASE, duplicate prevention under concurrency, the enrollment invariants and the tenant guard.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, Branch, createStudent, createInstitute, createBranch } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');
const { STUDENT_STATUS, OCCUPYING_STATUSES, ENDED_STATUSES, MAX_ENROLLMENTS, startOfUtcDay } = src('models/Student');
const { TenantScopeError } = src('utils/schema/tenantScope');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, Counter, StudentEvent, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const valid = (overrides = {}) => ({
  instituteId: w.A._id,
  branchId: w.a1._id,
  admissionNumber: 'STU-2026-0001',
  firstName: 'Ravi',
  lastName: 'Sharma',
  phone: '9876543210',
  ...overrides,
});
const make = (overrides) => Student.create(valid(overrides));
const reject = (promise, path) =>
  assert.rejects(promise, (err) => err.name === 'ValidationError' && Object.hasOwn(err.errors, path), `expected a ValidationError on "${path}"`);
const duplicate = (promise, field) =>
  assert.rejects(promise, (err) => err.code === 11000 && Object.hasOwn(err.keyPattern, field), `expected a duplicate-key error on "${field}"`);

describe('creating a student', () => {
  test('the minimum record: defaults, an opening enrollment, derived values, no account', async () => {
    const s = await make();
    assert.equal(s.status, 'active');
    assert.equal(s.middleName, '');
    assert.equal(s.gender, null);
    assert.equal(s.dateOfBirth, null);
    assert.equal(s.address.country, 'India');
    assert.equal(s.archivedAt, null);
    assert.equal(s.admissionDate.getTime(), startOfUtcDay().getTime(), 'admission date defaults to today (a calendar day)');
    assert.equal(s.enrollments.length, 1);
    assert.equal(String(s.enrollments[0].branchId), String(w.a1._id));
    assert.equal(s.enrollments[0].endedAt, null);
    assert.ok(s.enrollments[0]._id, 'an enrollment has its own id (future modules reference it)');
    assert.ok(!('userId' in s.toObject()), 'a student record is not an account');

    const stored = await Student.findById(s._id).select('+searchTerms +dedupeKey').byTenant(w.A._id).lean();
    assert.ok(stored.searchTerms.includes('ravi') && stored.searchTerms.includes('stu-2026-0001') && stored.searchTerms.includes('0001'));
    assert.match(stored.dedupeKey, /^[0-9a-f]{64}$/, 'no date of birth but a phone: the key is built from name + phone, as a digest');
  });

  test('the derived values are NOT returned unless asked for (select: false)', async () => {
    await make();
    const plain = await Student.findOne({}).byTenant(w.A._id).lean();
    assert.ok(!('searchTerms' in plain) && !('dedupeKey' in plain));
  });

  test('a full record round-trips, with names and contact normalized', async () => {
    const s = await make({
      firstName: '  Ravi ', middleName: 'Kumar', lastName: 'Sharma ', dateOfBirth: new Date('2008-05-05T00:00:00Z'), gender: 'male',
      email: ' Ravi@Example.TEST ', grade: 'Class 11', schoolName: 'City School',
      address: { line1: '12 MG Road', city: 'Lucknow', state: 'Uttar Pradesh', pincode: '226001' },
      admissionDate: new Date('2026-04-01T00:00:00Z'),
    });
    assert.deepEqual([s.firstName, s.middleName, s.lastName, s.email, s.gender, s.grade], ['Ravi', 'Kumar', 'Sharma', 'ravi@example.test', 'male', 'Class 11']);
    assert.equal(s.address.pincode, '226001');
    assert.equal(s.admissionDate.toISOString(), '2026-04-01T00:00:00.000Z');
  });

  test('required: institute, branch, admission number, first name', async () => {
    for (const field of ['instituteId', 'branchId', 'admissionNumber', 'firstName']) {
      const doc = valid();
      delete doc[field];
      await reject(Student.create(doc), field);
    }
  });

  test('a phone number or an e-mail is required — one is enough', async () => {
    await reject(make({ phone: '', email: '' }), 'phone');
    await make({ phone: '', email: 'only-email@example.test' });
    await make({ admissionNumber: 'STU-2026-0002', firstName: 'Meera', phone: '9000000001', email: '' });
  });

  test('field rules: phone, e-mail, PIN code, gender, status, lengths', async () => {
    await reject(make({ phone: '12345' }), 'phone');
    await reject(make({ phone: '5876543210' }), 'phone'); // an Indian mobile starts with 6-9
    await reject(make({ email: 'nope' }), 'email');
    await reject(make({ address: { pincode: '12ab' } }), 'address.pincode');
    await reject(make({ gender: 'robot' }), 'gender');
    await reject(make({ status: 'archived' }), 'status');
    await reject(make({ firstName: 'x'.repeat(61) }), 'firstName');
    await reject(make({ grade: 'x'.repeat(51) }), 'grade');
    await reject(make({ schoolName: 'x'.repeat(151) }), 'schoolName');
    await reject(make({ admissionNumber: 'x'.repeat(31) }), 'admissionNumber');
  });

  test('dates: a birth date must be in the past and after 1900; an admission date cannot be in the future', async () => {
    await reject(make({ dateOfBirth: new Date(Date.now() + 86400000) }), 'dateOfBirth');
    await reject(make({ dateOfBirth: new Date('1899-12-31') }), 'dateOfBirth');
    await make({ dateOfBirth: new Date('1900-01-01T00:00:00Z') });
    await reject(make({ admissionNumber: 'STU-2026-0003', firstName: 'Meera', phone: '9000000002', admissionDate: new Date(Date.now() + 3 * 86400000) }), 'admissionDate');
    // one day ahead is tolerated: an institute east of UTC entering "today" just after its local midnight
    await make({ admissionNumber: 'STU-2026-0004', firstName: 'Asha', phone: '9000000003', admissionDate: startOfUtcDay(new Date(Date.now() + 12 * 3600000)) });
  });

  test('at most 50 enrollments', async () => {
    const s = await make();
    const ended = Array.from({ length: MAX_ENROLLMENTS }, () => ({ branchId: w.a1._id, startedAt: new Date('2020-01-01'), endedAt: new Date('2020-06-01'), endReason: 'completed' }));
    await reject(make({ admissionNumber: 'STU-2026-0009', firstName: 'Many', phone: '9000000009', enrollments: [...ended, { branchId: w.a1._id }] }), 'enrollments');
    assert.ok(s);
  });
});

describe('tenant and branch ownership (the data-layer "foreign keys")', () => {
  test('the branch must belong to the SAME institute', async () => {
    await reject(make({ branchId: w.b1._id }), 'branchId'); // institute A, a branch of institute B
    await reject(Student.create(valid({ instituteId: w.B._id, branchId: w.a1._id })), 'branchId');
  });

  test('a branch that does not exist is refused', async () => {
    await reject(make({ branchId: '64b64b64b64b64b64b64b64b' }), 'branchId');
  });

  test('institute, branch, admission number and creator cannot be reassigned by an update', async () => {
    const s = await make({ createdBy: w.ownerA._id });
    await Student.updateOne({ _id: s._id }, { $set: { instituteId: w.B._id, branchId: w.a2._id, admissionNumber: 'STU-HACK-1', createdBy: w.ownerB._id, firstName: 'Changed' } }).byTenant(w.A._id);
    const after = await Student.findById(s._id).byTenant(w.A._id).lean();
    assert.equal(String(after.instituteId), String(w.A._id));
    assert.equal(String(after.branchId), String(w.a1._id));
    assert.equal(after.admissionNumber, 'STU-2026-0001');
    assert.equal(String(after.createdBy), String(w.ownerA._id));
    assert.equal(after.firstName, 'Changed', 'ordinary fields do change');
  });
});

describe('the tenant guard on students (the data-layer stand-in for row-level security)', () => {
  test('a query that does not name its tenant throws', async () => {
    await make();
    await assert.rejects(() => Student.find({}), TenantScopeError);
    await assert.rejects(() => Student.findOne({ admissionNumber: 'STU-2026-0001' }), TenantScopeError);
    await assert.rejects(() => Student.countDocuments({}), TenantScopeError);
    await assert.rejects(() => Student.updateMany({}, { $set: { firstName: 'x' } }), TenantScopeError);
    await assert.rejects(() => Student.deleteMany({}), TenantScopeError);
    await assert.rejects(() => Student.aggregate([{ $match: {} }]), TenantScopeError);
  });

  test('a tenant sees only its own students, however the filter is written', async () => {
    const a = await make();
    const b = await createStudent(w.B._id, w.b1._id);
    assert.deepEqual((await Student.find({}).byTenant(w.A._id).lean()).map((s) => String(s._id)), [String(a._id)]);
    assert.equal(await Student.findOne({ _id: a._id }).byTenant(w.B._id), null, "institute B cannot open institute A's student");
    assert.equal(await Student.findOne({ _id: b._id }).byTenant(w.A._id), null);
    // a hostile filter cannot widen the scope
    assert.equal((await Student.find({ instituteId: w.B._id }).byTenant(w.A._id).lean()).length, 0);
    assert.equal((await Student.find({ $or: [{ instituteId: w.B._id }, {}] }).byTenant(w.A._id).lean()).length, 1);
    assert.equal(await Student.countDocuments({}).byTenant(w.B._id), 1);
  });

  test('only an explicit, visible bypass sees across tenants', async () => {
    await make();
    await createStudent(w.B._id, w.b1._id);
    assert.equal(await Student.countDocuments({}).unscoped(), 2);
  });
});

describe('admission numbers are unique per institute — enforced by the database', () => {
  test('the same number twice in one institute is a duplicate-key error on the admission number', async () => {
    await make();
    await duplicate(make({ firstName: 'Other', phone: '9000000050' }), 'admissionNumber');
  });

  test('another institute may use the same number (the scope is the institute, not the platform)', async () => {
    await make();
    const other = await Student.create(valid({ instituteId: w.B._id, branchId: w.b1._id }));
    assert.equal(other.admissionNumber, 'STU-2026-0001');
  });

  test('another BRANCH of the same institute may not (one register per institute)', async () => {
    await make();
    await duplicate(make({ branchId: w.a2._id, firstName: 'Other', phone: '9000000051' }), 'admissionNumber');
  });
});

describe('duplicate prevention (a derived key under a unique partial index)', () => {
  const dob = new Date('2008-05-05T00:00:00Z');

  test('the same name and date of birth cannot be admitted twice in an institute', async () => {
    await make({ dateOfBirth: dob });
    await duplicate(make({ admissionNumber: 'STU-2026-0002', phone: '9000000060', dateOfBirth: dob }), 'dedupeKey');
    await duplicate(make({ admissionNumber: 'STU-2026-0003', firstName: ' RAVI', lastName: 'sharma', phone: '', email: 'x@y.test', dateOfBirth: dob }), 'dedupeKey');
  });

  test('a different date of birth, another institute, or a middle name makes it a different student', async () => {
    await make({ dateOfBirth: dob });
    await make({ admissionNumber: 'STU-2026-0002', phone: '9000000061', dateOfBirth: new Date('2008-05-06') });
    await make({ admissionNumber: 'STU-2026-0003', phone: '9000000062', dateOfBirth: dob, middleName: 'Kumar' });
    await Student.create(valid({ instituteId: w.B._id, branchId: w.b1._id, dateOfBirth: dob }));
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 3);
  });

  test('without a date of birth, the same name and phone is a duplicate; the same name with another phone is not', async () => {
    await make();
    await duplicate(make({ admissionNumber: 'STU-2026-0002' }), 'dedupeKey');
    await make({ admissionNumber: 'STU-2026-0003', phone: '9000000063' });
  });

  test('an archived student releases the key: the person may be admitted again', async () => {
    const old = await make({ dateOfBirth: dob, status: 'withdrawn', enrollments: [{ branchId: w.a1._id, endedAt: new Date(), endReason: 'withdrawn' }] });
    await Student.updateOne({ _id: old._id }, { $set: { archivedAt: new Date(), dedupeKey: null } }).byTenant(w.A._id);
    const again = await make({ admissionNumber: 'STU-2026-0002', phone: '9000000064', dateOfBirth: dob });
    assert.equal(again.status, 'active');
  });

  test('ten identical admissions at the same instant: exactly one is stored', async () => {
    const attempts = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => make({ admissionNumber: `STU-2026-${String(100 + i)}`, dateOfBirth: dob, phone: `90000001${String(i).padStart(2, '0')}` }))
    );
    assert.equal(attempts.filter((a) => a.status === 'fulfilled').length, 1);
    for (const a of attempts.filter((x) => x.status === 'rejected')) assert.equal(a.reason.code, 11000);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1);
  });
});

describe('enrollment invariants', () => {
  const closed = (extra = {}) => ({ branchId: w.a1._id, startedAt: new Date('2025-01-01'), endedAt: new Date('2025-12-31'), endReason: 'completed', ...extra });

  test('an enrolled student has exactly one open enrollment, whatever the (enrolled) status', async () => {
    for (const [i, status] of OCCUPYING_STATUSES.entries()) {
      const s = await make({ admissionNumber: `STU-2026-1${i}`, firstName: `S${i}`, phone: `90000002${i}0`, status });
      assert.equal(s.enrollments.filter((e) => !e.endedAt).length, 1, status);
    }
  });

  test('two open enrollments, or none while enrolled, is invalid', async () => {
    await reject(make({ enrollments: [{ branchId: w.a1._id }, { branchId: w.a1._id }] }), 'enrollments');
    await reject(make({ admissionNumber: 'STU-2026-0002', firstName: 'Closed', phone: '9000000070', enrollments: [closed()] }), 'enrollments');
  });

  test('a completed or withdrawn student has none open', async () => {
    for (const [i, status] of ENDED_STATUSES.entries()) {
      const s = await make({ admissionNumber: `STU-2026-2${i}`, firstName: `E${i}`, phone: `90000003${i}0`, status, enrollments: [closed({ endReason: status })] });
      assert.equal(s.enrollments.filter((e) => !e.endedAt).length, 0, status);
      await reject(make({ admissionNumber: `STU-2026-3${i}`, firstName: `F${i}`, phone: `90000004${i}0`, status, enrollments: [{ branchId: w.a1._id }] }), 'enrollments');
    }
  });

  test('re-admission keeps the history: an ended period, then a new open one', async () => {
    const s = await make({ enrollments: [closed(), { branchId: w.a1._id, startedAt: new Date('2026-04-01') }] });
    assert.deepEqual(s.enrollments.map((e) => !!e.endedAt), [true, false]);
  });

  test('an enrollment end reason is completed or withdrawn', async () => {
    await reject(make({ enrollments: [closed({ endReason: 'bored' }), { branchId: w.a1._id }] }), 'enrollments.0.endReason');
  });
});

describe('vocabulary', () => {
  test('five statuses, three of which occupy a plan seat', () => {
    assert.deepEqual(Object.values(STUDENT_STATUS).sort(), ['active', 'completed', 'inactive', 'suspended', 'withdrawn']);
    assert.deepEqual([...OCCUPYING_STATUSES].sort(), ['active', 'inactive', 'suspended']);
    assert.deepEqual([...ENDED_STATUSES].sort(), ['completed', 'withdrawn']);
  });

  test('the indexes the data model documents exist on the collection', async () => {
    const names = (await Student.collection.indexes()).map((i) => i.name).sort();
    assert.deepEqual(names, [
      'students_pkey',
      'students_institute_id_id_key',
      'idx_student_branch_list',
      'idx_student_institute_admission_unique',
      'idx_student_institute_dedupe_unique',
      'idx_student_institute_list',
      'idx_student_institute_search',
    ].sort());
    const byName = Object.fromEntries((await Student.collection.indexes()).map((i) => [i.name, i]));
    assert.equal(byName.idx_student_institute_admission_unique.unique, true);
    assert.equal(byName.idx_student_institute_dedupe_unique.unique, true);
    assert.match(byName.idx_student_institute_dedupe_unique.predicate, /dedupe_key IS NOT NULL/i);
  });

  test('a second institute and branch are created through the same factories (sanity for later suites)', async () => {
    const inst = await createInstitute();
    const branch = await createBranch(inst._id, { name: 'Branch X', code: 'X1', slug: 'x1' });
    const s = await createStudent(inst._id, branch._id);
    assert.equal(String(s.instituteId), String(inst._id));
  });
});
