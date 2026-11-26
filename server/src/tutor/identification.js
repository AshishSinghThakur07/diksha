// server/src/tutor/identification.js
// The tutorCode POLICY and its generator (docs/modules/module-11/ARCHITECTURE.md §5, DATA_MODEL.md §4).
//
//   TUT-<year of creation>-<sequence>        e.g.  TUT-2026-0001   TUT-2026-0042   TUT-2026-12345
//
// • UNIQUE PER INSTITUTE (not global): enforced by the database (unique index on instituteId + tutorCode).
// • ASSIGNED BY THE SERVER ONLY: the client cannot send one (strict schemas), so it can neither choose nor guess a code.
// • SAFE UNDER CONCURRENCY: the sequence is an atomic `$inc` on a Counter document per (institute, year) — never "read the maximum, add one".
//   Reuses the same Counter model and collection as the student admission-number sequence, under a different key prefix, so no new
//   infrastructure is introduced for essentially the same problem.
// • Codes are unique, NOT gap-free: a creation that fails after its code was issued (a duplicate, a plan limit verified after the write)
//   leaves a gap. Nothing may rely on the codes being consecutive.

const Counter = require('../models/Counter');

const PREFIX = 'TUT';
const MIN_DIGITS = 4;
const MAX_ATTEMPTS = 5;

/** The calendar year a tutor code is issued in (server clock). */
const codeYear = (when = new Date()) => new Date(when).getUTCFullYear();

const counterKey = (year) => `tutor:${year}`;

const formatTutorCode = (year, sequence) => `${PREFIX}-${year}-${String(sequence).padStart(MIN_DIGITS, '0')}`;

/**
 * The next tutor code for an institute.
 * @param {string|object} instituteId
 * @param {Date} [when]
 * @returns {Promise<string>}
 */
const nextTutorCode = async (instituteId, when = new Date()) => {
  const year = codeYear(when);
  const sequence = await Counter.next(instituteId, counterKey(year));
  return formatTutorCode(year, sequence);
};

module.exports = { PREFIX, MIN_DIGITS, MAX_ATTEMPTS, codeYear, counterKey, formatTutorCode, nextTutorCode };
