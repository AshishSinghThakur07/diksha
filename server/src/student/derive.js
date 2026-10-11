// server/src/student/derive.js
// Values DERIVED from a student's own fields. Pure (no database, no clock): the model uses them when a record is created and the service
// uses them when a record is edited, so both paths always agree. Nothing here is ever sent to a client.
//
//   nameKey       "Ravi  Kumar Sharma" → "ravi kumar sharma"   (lowercase, accent-stripped, single spaces)
//   searchTerms   the words a prefix search can match: name words + the admission number and its parts
//   dedupeKey     a SHA-256 digest that identifies "the same person" for duplicate prevention — no personal value is stored in the index

const crypto = require('crypto');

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
 * Prefix-searchable words: every word of the name, the admission number as a whole, and the parts of the admission number
 * ("stu-2026-0001" → "stu", "2026", "0001") so a user may type any of them. Unique, at most MAX_SEARCH_TERMS.
 */
const searchTermsFor = ({ firstName, middleName, lastName, admissionNumber } = {}) => {
  const terms = new Set(nameKey({ firstName, middleName, lastName }).split(WORD_SPLIT).filter(Boolean));
  const number = normalizeText(admissionNumber);
  if (number) {
    terms.add(number);
    for (const part of number.split('-')) if (part) terms.add(part);
  }
  return [...terms].slice(0, MAX_SEARCH_TERMS);
};

/** "YYYY-MM-DD" of a date (UTC), or '' when there is none. */
const isoDay = (value) => {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
};

/**
 * The key two records share when they are "the same student" in one institute (the unique index is per institute):
 *   name + date of birth;  else name + phone;  else name + e-mail;  else none (a bare name proves nothing).
 * Archived students have no key (their record is retired and may be admitted again).
 */
const dedupeKeyFor = ({ firstName, middleName, lastName, dateOfBirth, phone, email, archivedAt } = {}) => {
  if (archivedAt) return null;
  const name = nameKey({ firstName, middleName, lastName });
  if (!name) return null;
  const day = isoDay(dateOfBirth);
  let basis = null;
  if (day) basis = `dob:${day}`;
  else if (phone) basis = `phone:${phone}`;
  else if (email) basis = `email:${normalizeText(email)}`;
  if (!basis) return null;
  return crypto.createHash('sha256').update(`${name}|${basis}`).digest('hex');
};

/** The words of a search input, normalized the same way the index terms are. */
const searchTokens = (input) => normalizeText(input).split(WORD_SPLIT).filter(Boolean).slice(0, 5);

module.exports = { MAX_SEARCH_TERMS, normalizeText, nameKey, searchTermsFor, dedupeKeyFor, searchTokens, isoDay };
