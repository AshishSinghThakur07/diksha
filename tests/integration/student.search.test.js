// Module 09 / Sprint 05 — search, filters and pagination of the student list against a real MongoDB.
//
// Search is a case-insensitive, accent-insensitive PREFIX match on the words of the name and on the admission number (and its parts), every typed
// word having to match. It never looks at contact data and never uses an unanchored or user-built regular expression. Whatever is asked, the caller's
// tenant and branch scope are applied first and cannot be escaped.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { Student, Branch, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');
const clock = src('subscription/clock');
const { loadAccessContext } = src('authorization/accessContext');
const service = src('services/student.service');

const NOW = new Date('2026-06-15T10:00:00.000Z');
let w;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  const plan = await createPlan({ code: 'SEARCH' }, { 'branches.max': 10, 'students.max': 1000, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
  access = {
    ownerA: await loadAccessContext(w.ownerA, w.A._id),
    ownerB: await loadAccessContext(w.ownerB, w.B._id),
    adminA1: await loadAccessContext(w.adminA1, w.A._id),
    adminA2: await loadAccessContext(w.adminA2, w.A._id),
    tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
  };
});
afterEach(() => clock.resetClock());

let seq = 0;
const make = (branchId, overrides = {}) => {
  seq += 1;
  return createStudent(w.A._id, branchId, { admissionNumber: `STU-2026-${String(seq).padStart(4, '0')}`, phone: `9${String(300000000 + seq)}`, ...overrides });
};
const names = async (who, query) => (await service.listStudents(access[who], query)).students.map((s) => s.fullName).sort();
const code = (statusCode, errorCode) => (err) => err.statusCode === statusCode && err.errorCode === errorCode;

describe('search by name', () => {
  beforeEach(async () => {
    await make(w.a1._id, { firstName: 'Ravi', middleName: 'Kumar', lastName: 'Sharma' });
    await make(w.a1._id, { firstName: 'Ravina', lastName: 'Verma' });
    await make(w.a1._id, { firstName: 'Meera', lastName: 'Sharma' });
    await make(w.a1._id, { firstName: 'Zoë', lastName: 'Díaz' });
    await make(w.a1._id, { firstName: 'Anne-Marie', lastName: "O'Neil" });
  });

  test('a prefix of the first or the last name, in any case', async () => {
    assert.deepEqual(await names('ownerA', { search: 'rav' }), ['Ravi Kumar Sharma', 'Ravina Verma']);
    assert.deepEqual(await names('ownerA', { search: 'RAV' }), ['Ravi Kumar Sharma', 'Ravina Verma']);
    assert.deepEqual(await names('ownerA', { search: 'sharm' }), ['Meera Sharma', 'Ravi Kumar Sharma']);
    assert.deepEqual(await names('ownerA', { search: 'kum' }), ['Ravi Kumar Sharma'], 'a middle name is searchable too');
  });

  test('a match is at the START of a word, not anywhere inside it', async () => {
    assert.deepEqual(await names('ownerA', { search: 'avi' }), [], '"avi" is inside "Ravi", not the start of a word');
    assert.deepEqual(await names('ownerA', { search: 'harma' }), []);
  });

  test('every typed word must match: "ravi sharma" finds Ravi Sharma, not Ravina Verma nor Meera Sharma', async () => {
    assert.deepEqual(await names('ownerA', { search: 'ravi sharma' }), ['Ravi Kumar Sharma']);
    assert.deepEqual(await names('ownerA', { search: 'sharma ravi' }), ['Ravi Kumar Sharma'], 'the order does not matter');
    assert.deepEqual(await names('ownerA', { search: 'ravi verma' }), ['Ravina Verma']);
    assert.deepEqual(await names('ownerA', { search: 'ravi nobody' }), []);
  });

  test('accents do not matter, in either direction', async () => {
    assert.deepEqual(await names('ownerA', { search: 'zoe' }), ['Zoë Díaz']);
    assert.deepEqual(await names('ownerA', { search: 'Zoë' }), ['Zoë Díaz']);
    assert.deepEqual(await names('ownerA', { search: 'diaz' }), ['Zoë Díaz']);
  });

  test('name punctuation splits words: "Anne-Marie" and "O\'Neil" are found by each part', async () => {
    assert.deepEqual(await names('ownerA', { search: 'marie' }), ["Anne-Marie O'Neil"]);
    assert.deepEqual(await names('ownerA', { search: 'anne-marie' }), ["Anne-Marie O'Neil"]);
    assert.deepEqual(await names('ownerA', { search: 'neil' }), ["Anne-Marie O'Neil"]);
    assert.deepEqual(await names('ownerA', { search: "o'neil" }), ["Anne-Marie O'Neil"]);
  });

  test('extra spaces and surrounding whitespace are ignored; an empty search lists everyone', async () => {
    assert.deepEqual(await names('ownerA', { search: '   ravi    sharma  ' }), ['Ravi Kumar Sharma']);
    assert.equal((await names('ownerA', { search: '   ' })).length, 5);
    assert.equal((await names('ownerA', { search: '' })).length, 5);
  });

  test('search that is only punctuation matches nothing (it is not "match everything")', async () => {
    assert.deepEqual(await names('ownerA', { search: '...' }), []);
    assert.deepEqual(await names('ownerA', { search: "-'" }), []);
  });

  test('non-Latin names are searchable', async () => {
    await make(w.a1._id, { firstName: 'रवि', lastName: 'शर्मा' });
    assert.deepEqual(await names('ownerA', { search: 'रव' }), ['रवि शर्मा']);
  });
});

describe('search by admission number', () => {
  beforeEach(async () => {
    await make(w.a1._id, { firstName: 'Ravi', admissionNumber: 'STU-2026-0007' });
    await make(w.a1._id, { firstName: 'Meera', admissionNumber: 'STU-2026-0042' });
    await make(w.a1._id, { firstName: 'Asha', admissionNumber: 'STU-2025-0007' });
  });

  test('the whole number, or any part of it', async () => {
    const whole = (await service.listStudents(access.ownerA, { search: 'STU-2026-0007' })).students;
    assert.deepEqual(whole.map((s) => [s.firstName, s.admissionNumber]), [['Ravi', 'STU-2026-0007']], 'the whole number finds exactly that student');
    assert.equal((await service.listStudents(access.ownerA, { search: '0042' })).students[0].firstName, 'Meera');
    assert.equal((await service.listStudents(access.ownerA, { search: '2025' })).students[0].firstName, 'Asha');
    assert.equal((await service.listStudents(access.ownerA, { search: 'stu' })).students.length, 3);
  });

  test('the number and a name together narrow further', async () => {
    assert.equal((await service.listStudents(access.ownerA, { search: 'ravi 0007' })).students.length, 1);
    assert.equal((await service.listStudents(access.ownerA, { search: 'ravi 0042' })).students.length, 0);
  });
});

describe('what search must NOT do', () => {
  beforeEach(async () => {
    await make(w.a1._id, { firstName: 'Ravi', lastName: 'Sharma', phone: '9876543210', email: 'ravi.private@example.test', dateOfBirth: new Date('2008-05-05'), address: { city: 'Lucknow' } });
  });

  test('it never matches contact data, dates of birth or addresses (nothing sensitive is searchable)', async () => {
    for (const term of ['9876543210', '987654', 'ravi.private', 'example.test', '2008', '2008-05-05', 'lucknow']) {
      assert.deepEqual(await names('ownerA', { search: term }), [], term);
    }
  });

  test('regular-expression syntax is literal text, never interpreted', async () => {
    for (const term of ['.*', '.+', '^', '$', '(', ')', '[a-z]', '\\', '(?i)ravi', 'ravi|meera', 'r.vi', '{1,5}', '*', '?', '\\d+']) {
      const result = await names('ownerA', { search: term });
      assert.deepEqual(result, [], `"${term}" must not match as a pattern`);
    }
    assert.deepEqual(await names('ownerA', { search: 'ravi' }), ['Ravi Sharma']);
  });

  test('operator objects and arrays in the query are refused (400), never evaluated', async () => {
    for (const search of [{ $ne: null }, { $regex: '.*' }, ['ravi'], ['a', 'b']]) {
      await assert.rejects(() => service.listStudents(access.ownerA, { search }), (err) => err.statusCode === 400, JSON.stringify(search));
    }
  });

  test('a search over 100 characters is refused (400)', async () => {
    await assert.rejects(() => service.listStudents(access.ownerA, { search: 'a'.repeat(101) }), code(400, 'VALIDATION_ERROR'));
    assert.equal((await service.listStudents(access.ownerA, { search: 'a'.repeat(100) })).pagination.total, 0, 'exactly 100 is fine');
  });

  test('only the first five words are used, so a long input cannot build a huge query', async () => {
    const seven = 'ravi sharma stu 2026 one two three';
    await assert.doesNotReject(() => service.listStudents(access.ownerA, { search: seven }));
  });

  test('the response never contains the derived search terms', async () => {
    const d = await service.listStudents(access.ownerA, { search: 'ravi' });
    assert.ok(!JSON.stringify(d).includes('searchTerms') && !JSON.stringify(d).includes('dedupeKey'));
  });
});

describe('search stays inside the caller\'s scope', () => {
  test('another institute\'s student with the same name is never returned', async () => {
    await make(w.a1._id, { firstName: 'Ravi', lastName: 'Sharma' });
    await createStudent(w.B._id, w.b1._id, { firstName: 'Ravi', lastName: 'Sharma', admissionNumber: 'STU-2026-0001' });
    assert.equal((await service.listStudents(access.ownerA, { search: 'ravi' })).pagination.total, 1);
    assert.equal((await service.listStudents(access.ownerB, { search: 'ravi' })).pagination.total, 1);
    assert.deepEqual((await service.listStudents(access.ownerA, { search: 'ravi' })).students.map((s) => s.branch.name), ['A Main']);
  });

  test('a branch administrator finds only students of their own branch', async () => {
    await make(w.a1._id, { firstName: 'Ravi', lastName: 'One' });
    await make(w.a2._id, { firstName: 'Ravi', lastName: 'Two' });
    assert.deepEqual(await names('adminA1', { search: 'ravi' }), ['Ravi One']);
    assert.deepEqual(await names('adminA2', { search: 'ravi' }), ['Ravi Two']);
    assert.deepEqual(await names('ownerA', { search: 'ravi' }), ['Ravi One', 'Ravi Two']);
  });

  test('a filter cannot be used to reach another branch: naming a sibling branch is a 404 even with a search', async () => {
    await make(w.a2._id, { firstName: 'Ravi' });
    await assert.rejects(() => service.listStudents(access.adminA1, { search: 'ravi', branch: String(w.a2._id) }), code(404, 'NOT_FOUND'));
  });

  test('a search term that looks like a scope claim changes nothing', async () => {
    await make(w.a1._id, { firstName: 'Ravi' });
    await createStudent(w.B._id, w.b1._id, { firstName: 'Secret', admissionNumber: 'STU-2026-0001' });
    for (const search of [String(w.B._id), 'instituteId', '{"instituteId":"x"}', 'secret']) assert.deepEqual(await names('ownerA', { search }), [], search);
  });

  test('roles without student.read cannot search at all', async () => {
    await assert.rejects(() => service.listStudents(access.tutorA1, { search: 'ravi' }), code(403, 'FORBIDDEN'));
  });
});

describe('filters', () => {
  beforeEach(async () => {
    await make(w.a1._id, { firstName: 'Anil', admissionDate: new Date('2026-01-10') });
    await make(w.a1._id, { firstName: 'Bina', admissionDate: new Date('2026-02-10'), status: 'inactive' });
    await make(w.a2._id, { firstName: 'Charu', admissionDate: new Date('2026-03-10'), status: 'suspended' });
    await make(w.a2._id, { firstName: 'Deepa', admissionDate: new Date('2026-04-10') });
  });

  const firsts = async (who, q) => (await service.listStudents(access[who], q)).students.map((s) => s.firstName).sort();

  test('admission date range: inclusive at both ends', async () => {
    assert.deepEqual(await firsts('ownerA', { admittedFrom: '2026-02-10' }), ['Bina', 'Charu', 'Deepa']);
    assert.deepEqual(await firsts('ownerA', { admittedTo: '2026-02-10' }), ['Anil', 'Bina']);
    assert.deepEqual(await firsts('ownerA', { admittedFrom: '2026-02-10', admittedTo: '2026-03-10' }), ['Bina', 'Charu']);
    assert.deepEqual(await firsts('ownerA', { admittedFrom: '2026-02-11', admittedTo: '2026-03-09' }), []);
    assert.deepEqual(await firsts('ownerA', { admittedFrom: '2026-03-10', admittedTo: '2026-03-10' }), ['Charu'], 'a single day');
  });

  test('a reversed range, an impossible date or a non-date is a 400', async () => {
    for (const q of [{ admittedFrom: '2026-05-01', admittedTo: '2026-01-01' }, { admittedFrom: '2026-02-30' }, { admittedTo: 'yesterday' }, { admittedFrom: '2026-1-1' }, { admittedFrom: '' + 20260101 }, { admittedFrom: { $gt: '' } }]) {
      await assert.rejects(() => service.listStudents(access.ownerA, q), (err) => err.statusCode === 400, JSON.stringify(q));
    }
  });

  test('filters combine: status + branch + dates + search, all inside the scope', async () => {
    assert.deepEqual(await firsts('ownerA', { status: 'suspended', branch: String(w.a2._id) }), ['Charu']);
    assert.deepEqual(await firsts('ownerA', { branch: String(w.a2._id), admittedFrom: '2026-04-01' }), ['Deepa']);
    assert.deepEqual(await firsts('ownerA', { status: 'inactive', search: 'bin' }), ['Bina']);
    assert.deepEqual(await firsts('ownerA', { status: 'active', search: 'bin' }), []);
    assert.deepEqual(await firsts('adminA2', { status: 'suspended' }), ['Charu']);
    assert.deepEqual(await firsts('adminA1', { status: 'suspended' }), []);
  });

  test('archived: hidden by default; "include" shows both; "only" shows the archived ones', async () => {
    const old = await make(w.a1._id, { firstName: 'Old', status: 'withdrawn', enrollments: [{ branchId: w.a1._id, startedAt: new Date('2024-01-01'), endedAt: new Date('2024-12-01'), endReason: 'withdrawn' }] });
    await Student.updateOne({ _id: old._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id);
    assert.deepEqual(await firsts('ownerA', {}), ['Anil', 'Bina', 'Charu', 'Deepa']);
    assert.deepEqual(await firsts('ownerA', { archived: 'exclude' }), ['Anil', 'Bina', 'Charu', 'Deepa']);
    assert.deepEqual(await firsts('ownerA', { archived: 'include' }), ['Anil', 'Bina', 'Charu', 'Deepa', 'Old']);
    assert.deepEqual(await firsts('ownerA', { archived: 'only' }), ['Old']);
    assert.deepEqual(await firsts('ownerA', { archived: 'only', search: 'old' }), ['Old']);
    assert.deepEqual(await firsts('adminA2', { archived: 'only' }), [], 'scope still applies to archived records');
    await assert.rejects(() => service.listStudents(access.ownerA, { archived: 'everything' }), (err) => err.statusCode === 400);
  });

  test('the list says which students are archived', async () => {
    const old = await make(w.a1._id, { firstName: 'Old', status: 'completed', enrollments: [{ branchId: w.a1._id, startedAt: new Date('2024-01-01'), endedAt: new Date('2024-12-01'), endReason: 'completed' }] });
    await Student.updateOne({ _id: old._id }, { $set: { archivedAt: NOW } }).byTenant(w.A._id);
    const rows = (await service.listStudents(access.ownerA, { archived: 'include' })).students;
    assert.deepEqual(rows.filter((r) => r.archived).map((r) => r.firstName), ['Old']);
  });
});

describe('pagination of a filtered list', () => {
  beforeEach(async () => {
    for (let i = 0; i < 23; i += 1) await make(w.a1._id, { firstName: `Pupil${'abcdefghij'[Math.floor(i / 10)]}${'abcdefghij'[i % 10]}`, admissionDate: new Date(Date.UTC(2026, 0, 1 + i)) });
    for (let i = 0; i < 5; i += 1) await make(w.a2._id, { firstName: `Other${'abcdefghij'[i]}` });
  });

  test('totals and pages follow the FILTERED set, and no row repeats across pages', async () => {
    const q = { search: 'pupil', limit: '10' };
    const p1 = await service.listStudents(access.ownerA, { ...q, page: '1' });
    const p2 = await service.listStudents(access.ownerA, { ...q, page: '2' });
    const p3 = await service.listStudents(access.ownerA, { ...q, page: '3' });
    assert.deepEqual(p1.pagination, { total: 23, page: 1, limit: 10, pages: 3 });
    assert.deepEqual([p1.students.length, p2.students.length, p3.students.length], [10, 10, 3]);
    const ids = [...p1.students, ...p2.students, ...p3.students].map((s) => s.id);
    assert.equal(new Set(ids).size, 23);
    assert.equal((await service.listStudents(access.ownerA, { ...q, page: '4' })).students.length, 0);
  });

  test('a limit above 50 is refused; the page size is honoured', async () => {
    await assert.rejects(() => service.listStudents(access.ownerA, { limit: '51' }), (err) => err.statusCode === 400);
    assert.equal((await service.listStudents(access.ownerA, { limit: '7' })).students.length, 7);
  });

  test('sorting by name applies within the filtered set', async () => {
    const asc = (await service.listStudents(access.ownerA, { search: 'pupil', sort: 'name', limit: '5' })).students.map((s) => s.firstName);
    const desc = (await service.listStudents(access.ownerA, { search: 'pupil', sort: '-name', limit: '5' })).students.map((s) => s.firstName);
    assert.deepEqual(asc, [...asc].sort());
    assert.deepEqual(desc, [...desc].sort().reverse());
    assert.notDeepEqual(asc, desc);
  });
});
