// Module 11 / Sprint 02 — the Tutor model against a real MongoDB: validation, tenant ownership, tutor-code uniqueness enforced by the
// DATABASE, the linked-user uniqueness guard, and the tenant guard.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Tutor, createTutor, createInstitute } = require('../helpers/factories');
const { src } = require('../helpers/server');

const Counter = src('models/Counter');
const { TUTOR_STATUS, OCCUPYING_STATUSES, EMPLOYMENT_TYPES, MAX_EXPERTISE_SUBJECTS } = src('models/Tutor');
const { TenantScopeError } = src('utils/schema/tenantScope');

let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Tutor, Counter);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
});

const valid = (overrides = {}) => ({
  instituteId: w.A._id,
  tutorCode: 'TUT-2026-0001',
  firstName: 'Anita',
  lastName: 'Verma',
  phone: '9876543210',
  ...overrides,
});
const make = (overrides) => Tutor.create(valid(overrides));
const reject = (promise, path) =>
  assert.rejects(promise, (err) => err.name === 'ValidationError' && Object.hasOwn(err.errors, path), `expected a ValidationError on "${path}"`);
const duplicate = (promise, field) =>
  assert.rejects(promise, (err) => err.code === 11000 && Object.hasOwn(err.keyPattern, field), `expected a duplicate-key error on "${field}"`);

describe('creating a tutor', () => {
  test('the minimum record: defaults, derived values, no account', async () => {
    const t = await make();
    assert.equal(t.status, 'active');
    assert.equal(t.middleName, '');
    assert.equal(t.dateOfBirth, null);
    assert.equal(t.archivedAt, null);
    assert.equal(t.linkedUserId, null);
    assert.ok(!('password' in t.toObject()), 'a tutor record is not an account');

    const stored = await Tutor.findById(t._id).select('+searchTerms').byTenant(w.A._id).lean();
    assert.ok(stored.searchTerms.includes('anita') && stored.searchTerms.includes('tut-2026-0001') && stored.searchTerms.includes('0001'));
  });

  test('the derived values are NOT returned unless asked for (select: false)', async () => {
    await make();
    const plain = await Tutor.findOne({}).byTenant(w.A._id).lean();
    assert.ok(!('searchTerms' in plain));
  });

  test('a full record round-trips, with names and contact normalized', async () => {
    const t = await make({
      firstName: '  Anita ', middleName: 'Kumari', lastName: 'Verma ', dateOfBirth: new Date('1988-05-05T00:00:00Z'),
      email: ' Anita@Example.TEST ', qualificationSummary: 'M.Sc. Physics', experienceYears: 8, specialization: 'Mechanics', bio: 'Loves teaching.',
      expertiseSubjects: ['Physics', 'Mathematics'], employmentType: 'full_time', joiningDate: new Date('2020-06-01T00:00:00Z'),
    });
    assert.deepEqual([t.firstName, t.middleName, t.lastName, t.email, t.experienceYears], ['Anita', 'Kumari', 'Verma', 'anita@example.test', 8]);
    assert.deepEqual(t.expertiseSubjects, ['Physics', 'Mathematics']);
    assert.equal(t.employmentType, 'full_time');
  });

  test('required: institute, tutor code, first name', async () => {
    for (const field of ['instituteId', 'tutorCode', 'firstName']) {
      const doc = valid();
      delete doc[field];
      await reject(Tutor.create(doc), field);
    }
  });

  test('a phone number or an e-mail is required — one is enough', async () => {
    await reject(make({ phone: '', email: '' }), 'phone');
    await make({ phone: '', email: 'only-email@example.test' });
    await make({ tutorCode: 'TUT-2026-0002', firstName: 'Meera', phone: '9000000001', email: '' });
  });

  test('field rules: phone, e-mail, experience, expertise, employment type, lengths', async () => {
    await reject(make({ phone: '12345' }), 'phone');
    await reject(make({ phone: '5876543210' }), 'phone'); // an Indian mobile starts with 6-9
    await reject(make({ email: 'nope' }), 'email');
    await reject(make({ experienceYears: -1 }), 'experienceYears');
    await reject(make({ experienceYears: 61 }), 'experienceYears');
    await reject(make({ employmentType: 'freelance' }), 'employmentType');
    await reject(make({ firstName: 'x'.repeat(61) }), 'firstName');
    await reject(make({ bio: 'x'.repeat(1001) }), 'bio');
    await reject(make({ tutorCode: 'x'.repeat(31) }), 'tutorCode');
    await reject(make({ expertiseSubjects: Array.from({ length: MAX_EXPERTISE_SUBJECTS + 1 }, (_, i) => `Subject ${i}`) }), 'expertiseSubjects');
  });

  test('dates: a birth date must be in the past and after 1900; employment end date cannot precede joining', async () => {
    await reject(make({ dateOfBirth: new Date(Date.now() + 86400000) }), 'dateOfBirth');
    await reject(make({ dateOfBirth: new Date('1899-12-31') }), 'dateOfBirth');
    await make({ dateOfBirth: new Date('1900-01-01T00:00:00Z') });
    await reject(make({ joiningDate: new Date('2024-01-01'), employmentEndDate: new Date('2023-01-01') }), 'employmentEndDate');
    await make({ tutorCode: 'TUT-2026-0002', firstName: 'Meera', phone: '9000000002', joiningDate: new Date('2024-01-01'), employmentEndDate: new Date('2025-01-01') });
  });
});

describe('tenant ownership (the data-layer "foreign key")', () => {
  test('institute, tutor code and creator cannot be reassigned by an update', async () => {
    const t = await make({ createdBy: w.ownerA._id });
    await Tutor.updateOne({ _id: t._id }, { $set: { instituteId: w.B._id, tutorCode: 'TUT-HACK-1', createdBy: w.ownerB._id, firstName: 'Changed' } }).byTenant(w.A._id);
    const after = await Tutor.findById(t._id).byTenant(w.A._id).lean();
    assert.equal(String(after.instituteId), String(w.A._id));
    assert.equal(after.tutorCode, 'TUT-2026-0001');
    assert.equal(String(after.createdBy), String(w.ownerA._id));
    assert.equal(after.firstName, 'Changed', 'ordinary fields do change');
  });
});

describe('the tenant guard on tutors (the data-layer stand-in for row-level security)', () => {
  test('a query that does not name its tenant throws', async () => {
    await make();
    await assert.rejects(() => Tutor.find({}), TenantScopeError);
    await assert.rejects(() => Tutor.findOne({ tutorCode: 'TUT-2026-0001' }), TenantScopeError);
    await assert.rejects(() => Tutor.countDocuments({}), TenantScopeError);
    await assert.rejects(() => Tutor.updateMany({}, { $set: { firstName: 'x' } }), TenantScopeError);
    await assert.rejects(() => Tutor.deleteMany({}), TenantScopeError);
    await assert.rejects(() => Tutor.aggregate([{ $match: {} }]), TenantScopeError);
  });

  test('a tenant sees only its own tutors, however the filter is written', async () => {
    const a = await make();
    const b = await createTutor(w.B._id);
    assert.deepEqual((await Tutor.find({}).byTenant(w.A._id).lean()).map((t) => String(t._id)), [String(a._id)]);
    assert.equal(await Tutor.findOne({ _id: a._id }).byTenant(w.B._id), null, "institute B cannot open institute A's tutor");
    assert.equal(await Tutor.findOne({ _id: b._id }).byTenant(w.A._id), null);
    assert.equal((await Tutor.find({ instituteId: w.B._id }).byTenant(w.A._id).lean()).length, 0);
    assert.equal(await Tutor.countDocuments({}).byTenant(w.B._id), 1);
  });

  test('only an explicit, visible bypass sees across tenants', async () => {
    await make();
    await createTutor(w.B._id);
    assert.equal(await Tutor.countDocuments({}).unscoped(), 2);
  });
});

describe('tutor codes are unique per institute — enforced by the database', () => {
  test('the same code twice in one institute is a duplicate-key error', async () => {
    await make();
    await duplicate(make({ firstName: 'Other', phone: '9000000050' }), 'tutorCode');
  });

  test('another institute may use the same code (the scope is the institute, not the platform)', async () => {
    await make();
    const other = await Tutor.create(valid({ instituteId: w.B._id }));
    assert.equal(other.tutorCode, 'TUT-2026-0001');
  });
});

describe('the linked-user guard (account-linking foundation)', () => {
  test('one user can be linked to at most one tutor per institute', async () => {
    await make({ linkedUserId: w.tutorA1._id, linkedAt: new Date(), linkedBy: w.ownerA._id });
    await duplicate(make({ tutorCode: 'TUT-2026-0002', phone: '9000000055', linkedUserId: w.tutorA1._id }), 'linkedUserId');
  });

  test('without a linked user there is no conflict at all', async () => {
    await make();
    await make({ tutorCode: 'TUT-2026-0002', phone: '9000000056' });
  });
});

describe('vocabulary', () => {
  test('four statuses, three of which occupy a plan seat', () => {
    assert.deepEqual(Object.values(TUTOR_STATUS).sort(), ['active', 'archived', 'inactive', 'suspended']);
    assert.deepEqual([...OCCUPYING_STATUSES].sort(), ['active', 'inactive', 'suspended']);
    assert.deepEqual([...EMPLOYMENT_TYPES].sort(), ['contract', 'full_time', 'part_time', 'visiting']);
  });

  test('the indexes the data model documents exist on the collection', async () => {
    const names = (await Tutor.collection.indexes()).map((i) => i.name).sort();
    assert.deepEqual(names, [
      'tutors_pkey',
      'tutors_institute_id_id_key',
      'idx_tutor_institute_code_unique',
      'idx_tutor_institute_linked_user_unique',
      'idx_tutor_institute_list',
      'idx_tutor_institute_search',
    ].sort());
    const byName = Object.fromEntries((await Tutor.collection.indexes()).map((i) => [i.name, i]));
    assert.equal(byName.idx_tutor_institute_code_unique.unique, true);
    assert.equal(byName.idx_tutor_institute_linked_user_unique.unique, true);
    assert.match(byName.idx_tutor_institute_linked_user_unique.predicate, /linked_user_id IS NOT NULL/i);
  });

  test('a second institute is created through the same factories (sanity for later suites)', async () => {
    const inst = await createInstitute();
    const t = await createTutor(inst._id);
    assert.equal(String(t.instituteId), String(inst._id));
  });
});
