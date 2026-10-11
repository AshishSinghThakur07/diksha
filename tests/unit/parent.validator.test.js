// Module 10 / Sprint 03 — input validation for the Parent and guardian-relationship API. Strict bodies (unknown
// keys refused BY NAME), safe names, normalized contact data, at least one contact method, and a closed set of
// relationship types.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const v = src('validators/parent.validator');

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

describe('createParentSchema', () => {
  const create = (data) => ok(v.createParentSchema, data);
  const bad = (data) => errorsOf(v.createParentSchema, data);

  test('a minimum valid record', () => {
    const p = create({ firstName: 'Sunita', phone: '9876543210' });
    assert.equal(p.firstName, 'Sunita');
    assert.equal(p.phone, '9876543210');
  });

  test('a phone number or an e-mail is required', () => {
    assert.ok(bad({ firstName: 'NoContact' }));
    assert.ok(create({ firstName: 'EmailOnly', email: 'e@example.test' }));
  });

  test('names follow the same rules as Student: letters, spaces, apostrophes, hyphens, dots', () => {
    for (const name of ['', 'R4vi', '<script>', '123', 'x'.repeat(61)]) {
      assert.ok(bad({ firstName: name, phone: '9876543210' }).firstName, JSON.stringify(name));
    }
  });

  test('phone is normalized to 10 digits, e-mail is lower-cased', () => {
    assert.equal(create({ firstName: 'A', phone: '+91 98765-43210' }).phone, '9876543210');
    assert.equal(create({ firstName: 'A', email: ' A@Example.TEST ' }).email, 'a@example.test');
  });

  test('unknown keys are rejected by name (mass-assignment defence)', () => {
    assert.ok(bad({ firstName: 'A', phone: '9876543210', instituteId: 'x' }));
    assert.ok(bad({ firstName: 'A', phone: '9876543210', status: 'archived' }));
  });

  test('preferredLanguage must be one of the platform languages', () => {
    assert.equal(create({ firstName: 'A', phone: '9876543210', preferredLanguage: 'hi' }).preferredLanguage, 'hi');
    assert.ok(bad({ firstName: 'A', phone: '9876543210', preferredLanguage: 'fr' }));
  });
});

describe('updateParentSchema', () => {
  test('at least one field must be provided', () => {
    assert.ok(errorsOf(v.updateParentSchema, {}));
  });

  test('status, instituteId, archivedAt are not editable here', () => {
    assert.ok(errorsOf(v.updateParentSchema, { status: 'archived' }));
    assert.ok(errorsOf(v.updateParentSchema, { archivedAt: null }));
  });
});

describe('linkGuardianSchema', () => {
  const VALID_ID = '507f1f77bcf86cd799439011';
  test('requires a real relationship type', () => {
    assert.ok(ok(v.linkGuardianSchema, { studentId: VALID_ID, parentId: VALID_ID, relationshipType: 'MOTHER' }));
    assert.ok(errorsOf(v.linkGuardianSchema, { studentId: VALID_ID, parentId: VALID_ID, relationshipType: 'UNCLE' }));
  });

  test('isPrimary / isEmergencyContact default to false', () => {
    const r = ok(v.linkGuardianSchema, { studentId: VALID_ID, parentId: VALID_ID, relationshipType: 'FATHER' });
    assert.equal(r.isPrimary, false);
    assert.equal(r.isEmergencyContact, false);
  });

  test('a malformed id is rejected', () => {
    assert.ok(errorsOf(v.linkGuardianSchema, { studentId: 'nope', parentId: VALID_ID, relationshipType: 'FATHER' }));
  });
});

describe('updateGuardianRelationshipSchema', () => {
  test('at least one field must be provided', () => {
    assert.ok(errorsOf(v.updateGuardianRelationshipSchema, {}));
    assert.ok(ok(v.updateGuardianRelationshipSchema, { isPrimary: true }));
  });
});
