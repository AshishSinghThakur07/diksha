// server/src/student/admission.js
// The admission-number POLICY and its generator (docs/modules/module-09/ARCHITECTURE.md §4, ENROLLMENT.md).
//
//   STU-<year of admission>-<sequence>        e.g.  STU-2026-0001   STU-2026-0042   STU-2026-12345
//
// • UNIQUE PER INSTITUTE (not per branch): enforced by the database (unique index on instituteId + admissionNumber).
// • ASSIGNED BY THE SERVER ONLY: the client cannot send one (strict schemas), so it can neither choose nor guess a number.
// • SAFE UNDER CONCURRENCY: the sequence is an atomic `$inc` on a Counter document per (institute, year) — never "read the maximum, add one".
// • The prefix and layout are a PLATFORM DEFAULT kept in this one module; a per-institute prefix is a future setting. A number, once issued, never
//   changes, so changing the policy later never renumbers anyone.
// • Numbers are unique, NOT gap-free: an admission that fails after its number was issued (a duplicate, a plan limit verified after the write)
//   leaves a gap. Nothing may rely on the numbers being consecutive.

const Counter = require('../models/Counter');

const PREFIX = 'STU';
const MIN_DIGITS = 4;
const MAX_ATTEMPTS = 5;

/** The calendar year of an admission date (dates are calendar days stored at 00:00 UTC). */
const admissionYear = (admissionDate) => new Date(admissionDate).getUTCFullYear();

const counterKey = (year) => `admission:${year}`;

const formatAdmissionNumber = (year, sequence) => `${PREFIX}-${year}-${String(sequence).padStart(MIN_DIGITS, '0')}`;

/**
 * The next admission number for an institute, for a student admitted on `admissionDate`.
 * @param {string|object} instituteId
 * @param {Date} admissionDate
 * @returns {Promise<string>}
 */
const nextAdmissionNumber = async (instituteId, admissionDate) => {
  const year = admissionYear(admissionDate);
  const sequence = await Counter.next(instituteId, counterKey(year));
  return formatAdmissionNumber(year, sequence);
};

module.exports = { PREFIX, MIN_DIGITS, MAX_ATTEMPTS, admissionYear, counterKey, formatAdmissionNumber, nextAdmissionNumber };
