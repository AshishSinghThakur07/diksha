// Module 09 / Sprint 03 — input validation for the Student API. Strict bodies (unknown keys are refused BY NAME), safe names, real dates,
// normalized contact data, a closed set of statuses, and list queries that cannot widen anything.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const v = src('validators/student.validator');

/** The field → message map of a 400, or null when the input is valid. */
const errorsOf = (schema, data) => {
  try {
    v.parse(schema, data);
    return null;
  } catch (err) {
    assert.equal(err.statusCode, 400);
    assert.equal(err.errorCode, 'VALIDATION_ERROR');
    return err.fieldErrors;
  }
};
const ok = (schema, data) => v.parse(schema, data);

describe('updateStudentSchema', () => {
  const update = (data) => ok(v.updateStudentSchema, data);
  const bad = (data) => errorsOf(v.updateStudentSchema, data);

  test('names: letters of any script, spaces, apostrophes, hyphens and dots — never digits or markup', () => {
    for (const name of ['Ravi', "O'Neil", 'Anne-Marie', 'K. S.', 'Zoë', 'रवि', 'கருணா', 'Mary Ann']) {
      assert.equal(update({ firstName: name }).firstName, name, name);
    }
    for (const name of ['', '   ', 'R4vi', '<script>', 'Ravi;DROP', '123', '-Ravi', "'", 'x'.repeat(61), '{"$ne":1}']) {
      assert.ok(bad({ firstName: name }).firstName, JSON.stringify(name));
    }
    assert.ok(!bad({ middleName: '9' }) === false);
    assert.equal(update({ middleName: '' }).middleName, '', 'an optional name may be cleared');
    assert.equal(update({ lastName: '  Sharma ' }).lastName, 'Sharma', 'trimmed');
  });

  test('date of birth: a real calendar date in the past, after 1900; null clears it', () => {
    assert.equal(update({ dateOfBirth: '2008-05-05' }).dateOfBirth.toISOString(), '2008-05-05T00:00:00.000Z');
    assert.equal(update({ dateOfBirth: null }).dateOfBirth, null);
    for (const d of ['2026-02-30', '2008-13-01', '05/05/2008', '2008-5-5', '2008-05-05T10:00:00Z', '1899-12-31', '2999-01-01', '', 'tomorrow', 20080505]) {
      assert.ok(bad({ dateOfBirth: d }).dateOfBirth, String(d));
    }
  });

  test('gender: male, female, other or null — nothing else', () => {
    for (const g of ['male', 'female', 'other', null]) assert.equal(update({ gender: g }).gender, g);
    for (const g of ['Male', 'x', '', 5]) assert.ok(bad({ gender: g }).gender, String(g));
  });

  test('phone is normalized to 10 digits; e-mail is lower-cased; both may be cleared', () => {
    assert.equal(update({ phone: '+91 98765-43210' }).phone, '9876543210');
    assert.equal(update({ phone: '098765 43210' }).phone, '9876543210');
    assert.equal(update({ phone: '' }).phone, '');
    assert.equal(update({ email: ' Ravi@Example.TEST ' }).email, 'ravi@example.test');
    assert.equal(update({ email: '' }).email, '');
    assert.ok(bad({ phone: '12345' }).phone);
    assert.ok(bad({ phone: '5876543210' }).phone);
    assert.ok(bad({ email: 'nope' }).email);
    assert.ok(bad({ email: `${'a'.repeat(250)}@x.co` }).email);
  });

  test('address is a strict partial object; the PIN code is six digits', () => {
    assert.deepEqual(update({ address: { city: 'Lucknow', pincode: '226001' } }).address, { city: 'Lucknow', pincode: '226001' });
    assert.equal(update({ address: { pincode: '' } }).address.pincode, '');
    assert.ok(bad({ address: { pincode: '12ab' } })['address.pincode']);
    assert.ok(bad({ address: { line1: 'x'.repeat(201) } })['address.line1']);
    assert.deepEqual(bad({ address: { planet: 'Mars' } }), { 'address.planet': 'This field is not allowed.' });
  });

  test('grade and school have length limits', () => {
    assert.equal(update({ grade: 'Class 11', schoolName: 'City School' }).grade, 'Class 11');
    assert.ok(bad({ grade: 'x'.repeat(51) }).grade);
    assert.ok(bad({ schoolName: 'x'.repeat(151) }).schoolName);
  });

  test('server-controlled fields are refused BY NAME, never silently ignored (mass assignment)', () => {
    const forbidden = ['instituteId', 'branchId', 'admissionNumber', 'status', 'enrollments', 'archivedAt', 'archivedBy', 'createdBy', 'updatedBy',
      'searchTerms', 'dedupeKey', 'userId', 'password', 'role', 'admissionDate', '_id', 'id', '__v', 'createdAt'];
    for (const key of forbidden) {
      const errors = bad({ firstName: 'Ravi', [key]: 'x' });
      assert.deepEqual(errors, { [key]: 'This field is not allowed.' }, key);
    }
  });

  test('a hostile "__proto__" / "constructor" key is refused BY NAME too (the error map cannot swallow it), and nothing is polluted', () => {
    for (const key of ['__proto__', 'constructor', 'prototype']) {
      const errors = bad(JSON.parse(`{"firstName":"Ravi","${key}":{"admin":true}}`));
      assert.equal(Object.hasOwn(errors, key), true, `${key} must be named in the errors`);
      assert.equal(errors[key], 'This field is not allowed.', key);
    }
    assert.equal({}.admin, undefined);
    assert.equal(Object.getPrototypeOf(bad({ firstName: 'Ravi', x: 1 })), Object.prototype, 'the error map is an ordinary object');
  });

  test('at least one field is required; an empty body is not an update', () => {
    assert.ok(bad({})._);
    assert.ok(bad({ firstName: undefined })._);
    assert.ok(bad(undefined)._);
    assert.ok(bad(null));
    assert.ok(bad([]));
    assert.ok(bad('firstName=Ravi'));
  });

  test('the error never echoes the rejected value', () => {
    const errors = bad({ firstName: '<img src=x onerror=alert(1)>', phone: 'SECRET-PHONE' });
    assert.ok(!JSON.stringify(errors).includes('SECRET') && !JSON.stringify(errors).includes('onerror'));
  });
});

describe('createStudentSchema', () => {
  const create = (data) => ok(v.createStudentSchema, data);
  const bad = (data) => errorsOf(v.createStudentSchema, data);
  const BRANCH = '64b64b64b64b64b64b64b64b';
  const minimal = { branchId: BRANCH, firstName: 'Ravi', phone: '9876543210' };

  test('a branch and a first name are all that is required (the service adds "a phone or an e-mail")', () => {
    assert.equal(create({ branchId: BRANCH, firstName: 'Ravi' }).firstName, 'Ravi');
    assert.equal(create(minimal).branchId, BRANCH);
  });

  test('a missing branch or name is reported on its own field in plain words', () => {
    assert.equal(bad({ firstName: 'Ravi' }).branchId, 'Choose a branch.');
    assert.equal(bad({ ...minimal, branchId: null }).branchId, 'Choose a branch.');
    assert.equal(bad({ ...minimal, branchId: 'nope' }).branchId, 'Choose a branch.');
    assert.equal(bad({ ...minimal, branchId: { $ne: null } }).branchId, 'Choose a branch.');
    assert.ok(bad({ branchId: BRANCH }).firstName);
    assert.ok(bad({ ...minimal, firstName: '' }).firstName);
  });

  test('server-controlled fields are refused by name: nothing but the person and the branch can be sent', () => {
    for (const key of ['admissionNumber', 'status', 'instituteId', 'enrollments', 'archivedAt', 'createdBy', 'updatedBy', 'searchTerms', 'dedupeKey', 'userId', 'password',
      'role', 'plan', 'limit', 'usage', 'subscription', '_id', 'id']) {
      assert.deepEqual(bad({ ...minimal, [key]: 'x' }), { [key]: 'This field is not allowed.' }, key);
    }
  });

  test('the optional fields follow the edit rules; the admission date is a real day, not in the future', () => {
    const c = create({ ...minimal, dateOfBirth: '2008-05-05', gender: 'male', email: 'A@B.TEST', grade: 'Class 11', schoolName: 'City School', admissionDate: '2026-04-01', address: { city: 'Delhi' } });
    assert.equal(c.dateOfBirth.toISOString(), '2008-05-05T00:00:00.000Z');
    assert.equal(c.email, 'a@b.test');
    assert.equal(c.admissionDate.toISOString(), '2026-04-01T00:00:00.000Z');
    for (const d of ['2999-01-01', '2026-02-30', 'today', '']) assert.ok(bad({ ...minimal, admissionDate: d }).admissionDate, d);
    assert.ok(bad({ ...minimal, dateOfBirth: '1899-01-01' }).dateOfBirth);
    assert.equal(create({ ...minimal, dateOfBirth: null }).dateOfBirth, null);
  });

  test('the date check never throws on garbage (an impossible date is a 400, never a 500)', () => {
    for (const d of ['0000-00-00', '9999-99-99', '2026-00-10', '2026-13-01', '2026-02-29', '-001-01-01', '2026-1-1', '１２３４-01-01']) {
      assert.doesNotThrow(() => bad({ ...minimal, dateOfBirth: d }), d);
    }
  });
});

describe('changeStatusSchema', () => {
  test('a status from the closed set, with an optional short reason', () => {
    for (const s of ['active', 'inactive', 'suspended', 'completed', 'withdrawn']) assert.equal(ok(v.changeStatusSchema, { status: s }).status, s);
    assert.equal(ok(v.changeStatusSchema, { status: 'withdrawn', reason: '  Moved city ' }).reason, 'Moved city');
  });

  test('anything else is refused', () => {
    for (const s of ['archived', 'ACTIVE', '', 'deleted', null, 5, ['active'], { $ne: 1 }]) assert.ok(errorsOf(v.changeStatusSchema, { status: s }).status, String(s));
    assert.ok(errorsOf(v.changeStatusSchema, {}).status);
    assert.ok(errorsOf(v.changeStatusSchema, { status: 'active', reason: 'x'.repeat(201) }).reason);
    assert.deepEqual(errorsOf(v.changeStatusSchema, { status: 'active', branchId: '64b64b64b64b64b64b64b64b' }), { branchId: 'This field is not allowed.' });
    assert.deepEqual(errorsOf(v.changeStatusSchema, { status: 'active', enrollments: [] }), { enrollments: 'This field is not allowed.' });
  });
});

describe('archiveSchema', () => {
  test('nothing but an optional reason', () => {
    assert.deepEqual(ok(v.archiveSchema, {}), {});
    assert.equal(ok(v.archiveSchema, { reason: 'Left the area' }).reason, 'Left the area');
    assert.deepEqual(errorsOf(v.archiveSchema, { status: 'withdrawn' }), { status: 'This field is not allowed.' });
    assert.ok(errorsOf(v.archiveSchema, { reason: 'x'.repeat(201) }).reason);
  });
});

describe('listQuerySchema (stray parameters are stripped, never honoured)', () => {
  const list = (q) => ok(v.listQuerySchema, q);

  test('defaults: archived students left out, newest admission first, page 1, 20 per page', () => {
    assert.deepEqual(list({}), { archived: 'exclude', sort: '-admissionDate', page: 1, limit: 20 });
  });

  test('numbers arrive as strings from the URL and are coerced; limits are capped at 50', () => {
    assert.deepEqual(list({ page: '3', limit: '50' }), { archived: 'exclude', sort: '-admissionDate', page: 3, limit: 50 });
    for (const q of [{ limit: '51' }, { limit: '0' }, { limit: '-1' }, { limit: '1.5' }, { limit: 'x' }, { page: '0' }, { page: '100001' }, { page: 'one' }]) {
      assert.ok(errorsOf(v.listQuerySchema, q), JSON.stringify(q));
    }
  });

  test('status and sort come from closed sets; the branch is an id', () => {
    assert.equal(list({ status: 'suspended' }).status, 'suspended');
    assert.equal(list({ sort: 'name' }).sort, 'name');
    assert.equal(list({ branch: '64b64b64b64b64b64b64b64b' }).branch, '64b64b64b64b64b64b64b64b');
    for (const q of [{ status: 'archived' }, { status: 'x' }, { sort: 'phone' }, { sort: '-dateOfBirth' }, { sort: '$natural' }, { branch: 'nope' }, { branch: '{"$ne":1}' }]) {
      assert.ok(errorsOf(v.listQuerySchema, q), JSON.stringify(q));
    }
  });

  test('a stray instituteId / role / admissionNumber is stripped — it cannot change what is returned', () => {
    const q = list({ instituteId: '64b64b64b64b64b64b64b64b', role: 'SUPER_ADMIN', admissionNumber: 'STU-1', archivedAt: '1', status: 'active' });
    assert.deepEqual(q, { status: 'active', archived: 'exclude', sort: '-admissionDate', page: 1, limit: 20 });
  });
});

describe('what the validator exposes', () => {
  test('the personal fields are exactly the five the data model calls sensitive', () => {
    assert.deepEqual([...v.SENSITIVE_FIELDS].sort(), ['address', 'dateOfBirth', 'email', 'gender', 'phone']);
  });

  test('the name pattern rejects markup and digits but not other scripts', () => {
    assert.equal(v.NAME_REGEX.test('Ravi Kumar'), true);
    assert.equal(v.NAME_REGEX.test('रवि शर्मा'), true);
    assert.equal(v.NAME_REGEX.test('<b>'), false);
    assert.equal(v.NAME_REGEX.test('R2D2'), false);
  });
});
