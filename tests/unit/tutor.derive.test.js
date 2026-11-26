// Module 11 / Sprint 02 — the pure values derived from a tutor's own fields: normalized names and search terms.
// They are used by the model (creation) and by the service (edits), so they must be deterministic and must never leak a personal value.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { normalizeText, nameKey, searchTermsFor, searchTokens, isoDay, MAX_SEARCH_TERMS } = src('tutor/derive');

describe('normalizeText', () => {
  test('lowercases, strips accents, collapses whitespace', () => {
    assert.equal(normalizeText('  Zoë   Ñandú  '), 'zoe nandu');
    assert.equal(normalizeText('ANITA\tVERMA\n'), 'anita verma');
  });

  test('non-Latin scripts survive (Devanagari names are searchable)', () => {
    assert.equal(normalizeText('अनिता   वर्मा'), 'अनिता वर्मा');
  });

  test('anything that is not a string becomes text safely', () => {
    for (const v of [null, undefined, '', 0, false]) assert.equal(normalizeText(v), v === 0 ? '0' : v === false ? 'false' : '');
    assert.equal(normalizeText({ toString: () => 'Obj' }), 'obj');
  });
});

describe('nameKey', () => {
  test('joins the parts that exist', () => {
    assert.equal(nameKey({ firstName: 'Anita', middleName: '', lastName: 'Verma' }), 'anita verma');
    assert.equal(nameKey({ firstName: 'Anita', middleName: 'Kumari', lastName: 'Verma' }), 'anita kumari verma');
    assert.equal(nameKey({ firstName: 'Anita' }), 'anita');
    assert.equal(nameKey(), '');
  });
});

describe('searchTermsFor', () => {
  test('every name word, the tutor code and its parts — each once', () => {
    assert.deepEqual(searchTermsFor({ firstName: 'Anne-Marie', lastName: "O'Neil", tutorCode: 'TUT-2026-0001' }),
      ['anne', 'marie', 'o', 'neil', 'tut-2026-0001', 'tut', '2026', '0001']);
    assert.deepEqual(searchTermsFor({ firstName: 'Anita', lastName: 'Anita', tutorCode: '' }), ['anita']);
  });

  test('capped, so one very long name cannot bloat the index', () => {
    const many = Array.from({ length: 30 }, (_, i) => `w${i}`).join(' ');
    assert.equal(searchTermsFor({ firstName: many, tutorCode: 'TUT-1-1' }).length, MAX_SEARCH_TERMS);
  });

  test('never contains contact data or the date of birth', () => {
    const terms = searchTermsFor({ firstName: 'Anita', lastName: 'Verma', tutorCode: 'TUT-2026-0001', phone: '9876543210', email: 'a@x.test', dateOfBirth: new Date('1988-05-05') });
    assert.ok(!terms.some((t) => /9876543210|@|1988/.test(t)));
  });
});

describe('searchTokens and isoDay', () => {
  test('the words of a search input, normalized like the index terms, at most five', () => {
    assert.deepEqual(searchTokens('  Anita   VERMA '), ['anita', 'verma']);
    assert.deepEqual(searchTokens("O'Neil"), ['o', 'neil']);
    assert.deepEqual(searchTokens('a b c d e f g'), ['a', 'b', 'c', 'd', 'e']);
    assert.deepEqual(searchTokens(''), []);
    assert.deepEqual(searchTokens(null), []);
  });

  test('isoDay is the UTC calendar day, or empty', () => {
    assert.equal(isoDay(new Date('1988-05-05T23:59:59Z')), '1988-05-05');
    for (const bad of [null, undefined, '', 'not a date', NaN]) assert.equal(isoDay(bad), '', String(bad));
  });
});
