// server/src/academicSession/lifecycle.js
// The academic-session status lifecycle: the ONLY place that defines which status changes are legal
// (docs/modules/module-14/DATA_MODEL.md §4). Mirrors server/src/student/lifecycle.js.
//
//   upcoming → active        the session starts being used
//   upcoming → archived      cancelled before it ever started (never deleted — just retired)
//   active   → completed     the session ran its course
//   active   → archived      retired early (an administrative override)
//   completed → archived     retired after completion
//   archived  → (none)       terminal: an archived session can never move again
//
// completed → active is deliberately NOT allowed (unlike the student lifecycle's "reinstatement"): a
// session that has run its course does not reopen. If an institute needs to keep using it, it should not
// have been marked completed — there is no undo button for a historical fact at this layer. Who may change
// a status at all is decided by the permission, not here (session.manage_status).

const { SESSION_STATUS: S } = require('../models/AcademicSession');

const TRANSITIONS = Object.freeze({
  [S.UPCOMING]:  Object.freeze([S.ACTIVE, S.ARCHIVED]),
  [S.ACTIVE]:    Object.freeze([S.COMPLETED, S.ARCHIVED]),
  [S.COMPLETED]: Object.freeze([S.ARCHIVED]),
  [S.ARCHIVED]:  Object.freeze([]),
});

const canTransition = (from, to) => Object.hasOwn(TRANSITIONS, from) && TRANSITIONS[from].includes(to);

/** A status change away from `active` always drops `isCurrent` — only an active session may be current. */
const leavesActive = (from) => from === S.ACTIVE;

module.exports = { TRANSITIONS, canTransition, leavesActive };
