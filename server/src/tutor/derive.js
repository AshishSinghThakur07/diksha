// server/src/tutor/derive.js
// Values DERIVED from a tutor's own fields. Pure (no database, no clock): the model uses them when a record is created and the service
// uses them when a record is edited, so both paths always agree. Nothing here is ever sent to a client.
//
//   nameKey       "Ravi  Kumar Sharma" → "ravi kumar sharma"   (lowercase, accent-stripped, single spaces)
//   searchTerms   the words a prefix search can match: name words + the tutor code and its parts
//
// Mirrors server/src/student/derive.js exactly (same algorithm, applied to tutor fields). No dedupeKey is derived for tutors — see
// docs/modules/module-11/DATA_MODEL.md §4 for why duplicate prevention is not implemented for this domain.

const MAX_SEARCH_TERMS = 12;

/** Lowercase, strip accents / combining marks, collapse whitespace. Works for any script (NFKD leaves non-Latin letters intact). */
const normalizeText = (value) =>
  String(value === undefined || value === null ? '' : value)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** The three name parts as one normalized string. */
const nameKey = ({ firstName, middleName, lastName } = {}) =>
  [firstName, middleName, lastName].map(normalizeText).filter(Boolean).join(' ');

/** Split on whitespace and name punctuation: "O'Neil", "Anne-Marie", "K. S." are searchable by each part. */
const WORD_SPLIT = /[\s'’.\-_,]+/;

/**
 * Prefix-searchable words: every word of the name, the tutor code as a whole, and the parts of the tutor code
 * ("tut-2026-0001" → "tut", "2026", "0001") so a user may type any of them. Unique, at most MAX_SEARCH_TERMS.
 */
const searchTermsFor = ({ firstName, middleName, lastName, tutorCode } = {}) => {
  const terms = new Set(nameKey({ firstName, middleName, lastName }).split(WORD_SPLIT).filter(Boolean));
  const code = normalizeText(tutorCode);
  if (code) {
    terms.add(code);
    for (const part of code.split('-')) if (part) terms.add(part);
  }
  return [...terms].slice(0, MAX_SEARCH_TERMS);
};

/** "YYYY-MM-DD" of a date (UTC), or '' when there is none. */
const isoDay = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

/** The words of a search input, normalized the same way the index terms are. */
const searchTokens = (input) => normalizeText(input).split(WORD_SPLIT).filter(Boolean).slice(0, 5);

module.exports = { MAX_SEARCH_TERMS, normalizeText, nameKey, searchTermsFor, searchTokens, isoDay };
