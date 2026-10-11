// Module 09 / Sprint 02 — the pure values derived from a student's own fields: normalized names, search terms and the duplicate key.
// They are used by the model (admission) and by the service (edits), so they must be deterministic and must never leak a personal value.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { normalizeText, nameKey, searchTermsFor, dedupeKeyFor, searchTokens, isoDay, MAX_SEARCH_TERMS } = src('student/derive');

describe('normalizeText', () => {
  test('lowercases, strips accents, collapses whitespace', () => {
    assert.equal(normalizeText('  Zoë   Ñandú  '), 'zoe nandu');
    assert.equal(normalizeText('RAVI\tKUMAR\n'), 'ravi kumar');
  });

  test('non-Latin scripts survive (Devanagari names are searchable)', () => {
    assert.equal(normalizeText('रवि   शर्मा'), 'रवि शर्मा');
  });

  test('anything that is not a string becomes text safely', () => {
    for (const v of [null, undefined, '', 0, false]) assert.equal(normalizeText(v), v === 0 ? '0' : v === false ? 'false' : '');
    assert.equal(normalizeText({ toString: () => 'Obj' }), 'obj');
  });
});

describe('nameKey', () => {
  test('joins the parts that exist', () => {
    assert.equal(nameKey({ firstName: 'Ravi', middleName: '', lastName: 'Sharma' }), 'ravi sharma');
    assert.equal(nameKey({ firstName: 'Ravi', middleName: 'Kumar', lastName: 'Sharma' }), 'ravi kumar sharma');
    assert.equal(nameKey({ firstName: 'Ravi' }), 'ravi');
    assert.equal(nameKey(), '');
  });
});

describe('searchTermsFor', () => {
  test('every name word, the admission number and its parts — each once', () => {
    assert.deepEqual(searchTermsFor({ firstName: 'Anne-Marie', lastName: "O'Neil", admissionNumber: 'STU-2026-0001' }),
      ['anne', 'marie', 'o', 'neil', 'stu-2026-0001', 'stu', '2026', '0001']);
    assert.deepEqual(searchTermsFor({ firstName: 'Ravi', lastName: 'Ravi', admissionNumber: '' }), ['ravi']);
  });

  test('capped, so one very long name cannot bloat the index', () => {
    const many = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
    assert.equal(searchTermsFor({ firstName: many, admissionNumber: 'STU-1-1' }).length, MAX_SEARCH_TERMS);
  });

  test('never contains contact data or the date of birth', () => {
    const terms = searchTermsFor({ firstName: 'Ravi', lastName: 'Sharma', admissionNumber: 'STU-2026-0001', phone: '9876543210', email: 'r@x.test', dateOfBirth: new Date('2008-05-05') });
    assert.ok(!terms.some((t) => /9876543210|@|2008/.test(t)));
  });
});

describe('dedupeKeyFor', () => {
  const base = { firstName: 'Ravi', lastName: 'Sharma' };
  const dob = new Date('2008-05-05T00:00:00.000Z');

  test('the same person gives the same key, written however it is typed', () => {
    const a = dedupeKeyFor({ ...base, dateOfBirth: dob });
    assert.match(a, /^[0-9a-f]{64}$/);
    assert.equal(dedupeKeyFor({ firstName: ' RAVI ', lastName: 'sharma', dateOfBirth: new Date('2008-05-05T13:30:00Z') }), a, 'case, spaces and the time of day do not matter');
    assert.equal(dedupeKeyFor({ firstName: 'Rävi', lastName: 'Sharma', dateOfBirth: dob }), a, 'accents do not matter');
  });

  test('a different date of birth, name or middle name is a different person', () => {
    const a = dedupeKeyFor({ ...base, dateOfBirth: dob });
    assert.notEqual(dedupeKeyFor({ ...base, dateOfBirth: new Date('2008-05-06') }), a);
    assert.notEqual(dedupeKeyFor({ firstName: 'Ravi', lastName: 'Verma', dateOfBirth: dob }), a);
    assert.notEqual(dedupeKeyFor({ ...base, middleName: 'Kumar', dateOfBirth: dob }), a, 'a middle name tells namesakes apart');
  });

  test('without a date of birth it falls back to the phone, then the e-mail — and a bare name has no key', () => {
    const byPhone = dedupeKeyFor({ ...base, phone: '9876543210' });
    const byEmail = dedupeKeyFor({ ...base, email: 'ravi@example.test' });
    assert.ok(byPhone && byEmail && byPhone !== byEmail);
    assert.notEqual(dedupeKeyFor({ ...base, phone: '9876543211' }), byPhone);
    assert.equal(dedupeKeyFor({ ...base }), null);
    assert.equal(dedupeKeyFor({ firstName: '', lastName: '', dateOfBirth: dob }), null);
  });

  test('the date of birth wins over the phone (siblings share a phone, not a birthday)', () => {
    assert.equal(dedupeKeyFor({ ...base, dateOfBirth: dob, phone: '9876543210' }), dedupeKeyFor({ ...base, dateOfBirth: dob, phone: '9000000000' }));
  });

  test('an archived student has no key (the record is retired and the person may be admitted again)', () => {
    assert.equal(dedupeKeyFor({ ...base, dateOfBirth: dob, archivedAt: new Date() }), null);
  });

  test('the key is a digest: no part of the name, date or phone appears in it', () => {
    const key = dedupeKeyFor({ ...base, dateOfBirth: dob, phone: '9876543210' });
    for (const secret of ['ravi', 'sharma', '2008', '9876543210']) assert.ok(!key.includes(secret), secret);
  });
});

describe('searchTokens and isoDay', () => {
  test('the words of a search input, normalized like the index terms, at most five', () => {
    assert.deepEqual(searchTokens('  Ravi   SHARMA '), ['ravi', 'sharma']);
    assert.deepEqual(searchTokens("O'Neil"), ['o', 'neil']);
    assert.deepEqual(searchTokens('a b c d e f g'), ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(searchTokens(''), []);
    assert.deepEqual(searchTokens(null), []);
  });

  test('isoDay is the UTC calendar day, or empty', () => {
    assert.equal(isoDay(new Date('2008-05-05T23:59:59Z')), '2008-05-05');
    for (const bad of [null, undefined, '', 'not a date', NaN]) assert.equal(isoDay(bad), '', String(bad));
  });
});
