// Module 09 / Sprint 05 — the client's student form validation is a MIRROR of the server's, for instant feedback only. The server stays the
// authority; this test keeps the two rule sets from drifting apart: the same input must be accepted by both or refused by both, on the same
// field, and the payload the client builds must be accepted by the server unchanged in meaning.

const { test, describe, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { src } = require('../helpers/server');

const server = src('validators/student.validator');

let client;

before(async () => {
  client = await import(pathToFileURL(path.resolve(__dirname, '../../client/src/utils/studentValidation.js')).href);
});

const BRANCH = '0123456789abcdef01234567';
const BASE = { branchId: BRANCH, firstName: 'Ravi', phone: '9876543210' };

/** Server errors keyed like the form's fields ("address.pincode" → "pincode"); null when the input is valid. */
const serverErrors = (payload, schema = server.createStudentSchema) => {
  try {
    server.parse(schema, payload);
    return null;
  } catch (err) {
    assert.equal(err.statusCode, 400);
    return client.mapServerErrors(err.fieldErrors);
  }
};

const long = (n) => 'x'.repeat(n);

// [label, overrides of BASE]
const CASES = [
  ['minimal admission', {}],
  ['full admission', {
    middleName: 'Kumar', lastName: 'Sharma', dateOfBirth: '2008-05-05', gender: 'male', email: 'Ravi@Example.com', line1: '12 MG Road', line2: 'Near park',
    city: 'Bengaluru', state: 'Karnataka', pincode: '560001', country: 'India', grade: 'Class 10', schoolName: 'City High School', admissionDate: '2020-01-01',
  }],
  ['only an email', { phone: '', email: 'ravi@example.com' }],

  ['first name empty', { firstName: '' }],
  ['first name blank', { firstName: '   ' }],
  ['first name with a digit', { firstName: 'R4vi' }],
  ['first name with markup', { firstName: '<b>Ravi</b>' }],
  ['first name with an apostrophe', { firstName: "O'Neil" }],
  ['first name in Devanagari', { firstName: 'रवि' }],
  ['first name in Tamil', { firstName: 'கருணா' }],
  ['first name starts with a hyphen', { firstName: '-Ravi' }],
  ['first name 60 characters', { firstName: long(60) }],
  ['first name 61 characters', { firstName: long(61) }],
  ['middle name with a digit', { middleName: '9' }],
  ['middle name cleared', { middleName: '' }],
  ['last name with a symbol', { lastName: 'Sharma;DROP' }],
  ['last name with a hyphen', { lastName: 'Sharma-Verma' }],

  ['date of birth fine', { dateOfBirth: '2008-05-05' }],
  ['date of birth impossible', { dateOfBirth: '2026-02-30' }],
  ['date of birth month 13', { dateOfBirth: '2008-13-01' }],
  ['date of birth before 1900', { dateOfBirth: '1899-12-31' }],
  ['date of birth in the far future', { dateOfBirth: '2999-01-01' }],
  ['date of birth in words', { dateOfBirth: 'yesterday' }],
  ['date of birth in another format', { dateOfBirth: '05-05-2008' }],
  ['gender allowed', { gender: 'female' }],
  ['gender not allowed', { gender: 'x' }],

  ['phone with +91 and punctuation', { phone: '+91 98765-43210' }],
  ['phone with a leading zero', { phone: '09876543210' }],
  ['phone with the country code', { phone: '919876543210' }],
  ['phone too short', { phone: '12345' }],
  ['phone starting with 5', { phone: '5876543210' }],
  ['phone with letters', { phone: '98765abcde' }],
  ['email fine', { email: 'a@b.co' }],
  ['email upper case', { email: 'A@B.CO' }],
  ['email without a domain dot', { email: 'a@b' }],
  ['email not an address', { email: 'not-an-email' }],
  ['email with a space', { email: 'a b@c.co' }],
  ['email 255 characters', { email: `${long(246)}@b.co` }],

  ['address line 1 at the limit', { line1: long(200) }],
  ['address line 1 over', { line1: long(201) }],
  ['address line 2 over', { line2: long(201) }],
  ['city over', { city: long(101) }],
  ['state over', { state: long(101) }],
  ['country over', { country: long(101) }],
  ['pincode fine', { pincode: '560001' }],
  ['pincode too short', { pincode: '12345' }],
  ['pincode too long', { pincode: '1234567' }],
  ['pincode with letters', { pincode: 'abcdef' }],
  ['grade over', { grade: long(51) }],
  ['school over', { schoolName: long(151) }],

  ['admission date past', { admissionDate: '2020-01-01' }],
  ['admission date far future', { admissionDate: '2999-01-01' }],
  ['admission date impossible', { admissionDate: '2026-02-30' }],

  ['branch missing', { branchId: '' }],
  ['branch not an id', { branchId: 'xyz' }],
  ['branch one character short', { branchId: BRANCH.slice(1) }],
  ['branch with a non-hex character', { branchId: `${BRANCH.slice(1)}g` }],

  ['several errors at once', { firstName: '', phone: '123', email: 'nope', pincode: '1', dateOfBirth: 'x' }],
];

describe('the client accepts and refuses what the server accepts and refuses — on the same fields', () => {
  for (const [label, overrides] of CASES) {
    test(label, () => {
      const form = { ...client.EMPTY_STUDENT_FORM, ...BASE, ...overrides };
      const mine = client.validateStudentValues(form);
      const payload = client.toCreatePayload(mine.values);
      const theirs = serverErrors(payload);

      assert.deepEqual(
        Object.keys(mine.errors).sort(),
        theirs ? Object.keys(theirs).sort() : [],
        `client: ${JSON.stringify(mine.errors)} / server: ${JSON.stringify(theirs)}`
      );
      assert.equal(mine.isValid, theirs === null);
    });
  }
});

describe('where both sides word an error, they word it the same', () => {
  for (const key of ['firstName', 'name', 'phone', 'email', 'pincode', 'gender', 'branchId']) {
    test(`message for ${key}`, () => {
      const probe = {
        firstName: { firstName: 'R4' },
        name: { lastName: '9' },
        phone: { phone: '12' },
        email: { email: 'nope' },
        pincode: { pincode: '1' },
        gender: { gender: 'x' },
        branchId: { branchId: 'nope' },
      }[key];
      const field = Object.keys(probe)[0];
      const mine = client.validateStudentValues({ ...client.EMPTY_STUDENT_FORM, ...BASE, ...probe }).errors[field];
      const theirs = serverErrors(client.toCreatePayload(client.normalizeStudentValues({ ...client.EMPTY_STUDENT_FORM, ...BASE, ...probe })))[field];
      assert.ok(mine && theirs, key);
      assert.equal(mine, theirs);
      assert.equal(mine, client.MESSAGES[key]);
    });
  }
});

describe('the shared patterns are the same patterns', () => {
  test('the name pattern is identical (same source, same flags)', () => {
    assert.equal(client.NAME_REGEX.source, server.NAME_REGEX.source);
    assert.equal(client.NAME_REGEX.flags, server.NAME_REGEX.flags);
  });

  test('the genders equal the model\'s', () => {
    const { GENDERS } = src('models/Student');
    assert.deepEqual([...client.GENDERS].sort(), [...GENDERS].sort());
  });
});

describe('what the client sends is what the server stores', () => {
  test('phone and e-mail are normalized the same way on both sides', () => {
    const form = { ...client.EMPTY_STUDENT_FORM, ...BASE, phone: '+91 98765-43210', email: '  Ravi@Example.COM ' };
    const mine = client.validateStudentValues(form);
    assert.equal(mine.isValid, true);
    const stored = server.parse(server.createStudentSchema, client.toCreatePayload(mine.values));
    assert.equal(stored.phone, mine.values.phone);
    assert.equal(stored.phone, '9876543210');
    assert.equal(stored.email, mine.values.email);
    assert.equal(stored.email, 'ravi@example.com');
  });

  test('an admission carries only what was filled in, and the default country alone is not an address', () => {
    const payload = client.toCreatePayload(client.validateStudentValues({ ...client.EMPTY_STUDENT_FORM, ...BASE }).values);
    assert.deepEqual(payload, { branchId: BRANCH, firstName: 'Ravi', phone: '9876543210' });
    const withCity = client.toCreatePayload(client.validateStudentValues({ ...client.EMPTY_STUDENT_FORM, ...BASE, city: 'Pune' }).values);
    assert.deepEqual(withCity.address, { city: 'Pune', country: 'India' });
  });

  test('an admission payload never names a field the server keeps for itself', () => {
    const everything = client.toCreatePayload(client.validateStudentValues({
      ...client.EMPTY_STUDENT_FORM, ...BASE, middleName: 'K', lastName: 'S', dateOfBirth: '2008-05-05', gender: 'male', email: 'a@b.co',
      line1: 'x', city: 'y', pincode: '560001', grade: '10', schoolName: 'z', admissionDate: '2020-01-01',
    }).values);
    for (const forbidden of ['instituteId', 'status', 'admissionNumber', 'enrollments', 'archivedAt', 'createdBy', 'searchTerms', 'dedupeKey', 'id', '_id']) {
      assert.ok(!(forbidden in everything), forbidden);
    }
    server.parse(server.createStudentSchema, everything); // and the strict server schema takes it
  });

  test('an edit sends only the fields that changed, and the server takes it', () => {
    const before = { ...client.EMPTY_STUDENT_FORM, ...BASE, city: 'Pune' };
    assert.equal(client.toUpdatePayload(before, before), null, 'nothing changed → nothing sent');
    assert.equal(client.isDirty(before, before), false);

    const after = { ...before, firstName: 'Rohan', city: 'Mumbai', gender: 'male', dateOfBirth: '2008-05-05', email: 'R@X.CO' };
    const payload = client.toUpdatePayload(before, after);
    assert.deepEqual(Object.keys(payload).sort(), ['address', 'dateOfBirth', 'email', 'firstName', 'gender']);
    assert.deepEqual(payload.address, { city: 'Mumbai' });
    assert.equal(payload.email, 'r@x.co');
    assert.equal(client.isDirty(before, after), true);
    server.parse(server.updateStudentSchema, payload);
    assert.equal('branchId' in payload, false, 'the branch cannot be edited');
  });

  test('clearing a date of birth or a gender is sent as null — which the server accepts', () => {
    const before = { ...client.EMPTY_STUDENT_FORM, ...BASE, gender: 'male', dateOfBirth: '2008-05-05' };
    const payload = client.toUpdatePayload(before, { ...before, gender: '', dateOfBirth: '' });
    assert.deepEqual(payload, { dateOfBirth: null, gender: null });
    const stored = server.parse(server.updateStudentSchema, payload);
    assert.equal(stored.dateOfBirth, null);
    assert.equal(stored.gender, null);
  });

  test('a student from the API becomes form values; fields the caller may not see are simply empty', () => {
    const values = client.studentToFormValues({
      branch: { id: BRANCH, name: 'Main' }, firstName: 'Ravi', lastName: 'S', admissionDate: '2020-01-01T00:00:00.000Z', dateOfBirth: '2008-05-05T00:00:00.000Z',
      address: { city: 'Pune' },
    });
    assert.equal(values.branchId, BRANCH);
    assert.equal(values.admissionDate, '2020-01-01');
    assert.equal(values.dateOfBirth, '2008-05-05');
    assert.equal(values.city, 'Pune');
    assert.equal(values.phone, '');
    assert.equal(values.email, '');
    assert.equal(values.gender, '');
    assert.equal(values.country, 'India');
    assert.deepEqual(client.studentToFormValues({}), { ...client.EMPTY_STUDENT_FORM });
  });

  test('a server error on a nested field lands on the form field of the same name', () => {
    assert.deepEqual(client.mapServerErrors({ 'address.pincode': 'bad', firstName: 'bad too' }), { pincode: 'bad', firstName: 'bad too' });
    assert.deepEqual(client.mapServerErrors(undefined), {});
  });
});

describe('phone normalization', () => {
  test('equals the server\'s', () => {
    const { normalizePhone } = src('validators/branch.validator');
    for (const raw of ['9876543210', '+91 98765 43210', '+919876543210', '919876543210', '09876543210', '(98765) 43210', '98765-43210', '98765.43210', '  98765 43210  ', '12345', '', '+1 555 123 4567', 'abc']) {
      assert.equal(client.normalizePhone(raw), normalizePhone(raw), JSON.stringify(raw));
    }
  });
});
