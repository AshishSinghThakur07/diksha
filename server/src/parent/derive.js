// server/src/parent/derive.js
// Values DERIVED from a parent's own fields. Pure (no database, no clock) — same shape as server/src/student/derive.js so both
// domains agree on how search and advisory-dedupe keys are built. Nothing here is ever sent to a client.
//
//   searchTerms   the words a prefix search can match: name words + normalized phone/alternate phone
//   dedupeKey     ADVISORY ONLY (no unique index on it, see docs/modules/module-10/DATA_MODEL.md) — name + phone/email,
//                 used to surface "possible duplicate" hints, never to block a write

const crypto = require('crypto');
const { normalizeText, nameKey } = require('../student/derive');

const MAX_SEARCH_TERMS = 12;
const WORD_SPLIT = /[\s'’.\-_,]+/;

const searchTermsFor = ({ firstName, middleName, lastName, phone, alternatePhone } = {}) => {
  const terms = new Set(nameKey({ firstName, middleName, lastName }).split(WORD_SPLIT).filter(Boolean));
  for (const p of [phone, alternatePhone]) if (p) terms.add(normalizeText(p));
  return [...terms].slice(0, MAX_SEARCH_TERMS);
};

/**
 * The key two records share when they are "possibly the same guardian" in one institute:
 *   name + phone;  else name + alternatePhone;  else name + e-mail;  else none.
 * Archived parents have no key. Unlike Student's dedupeKey, this is NEVER backed by a unique index —
 * a guardian legitimately gets re-entered by different staff before anyone links or merges them.
 */
const dedupeKeyFor = ({ firstName, middleName, lastName, phone, alternatePhone, email, status } = {}) => {
  if (status === 'archived') return null;
  const name = nameKey({ firstName, middleName, lastName });
  if (!name) return null;
  let basis = null;
  if (phone) basis = `phone:${phone}`;
  else if (alternatePhone) basis = `phone:${alternatePhone}`;
  else if (email) basis = `email:${normalizeText(email)}`;
  if (!basis) return null;
  return crypto.createHash('sha256').update(`${name}|${basis}`).digest('hex');
};

module.exports = { MAX_SEARCH_TERMS, searchTermsFor, dedupeKeyFor };
