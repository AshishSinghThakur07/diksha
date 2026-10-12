// server/src/tutor/lifecycle.js
// The tutor status lifecycle: the ONLY place that defines which status changes are legal (docs/modules/module-11/DATA_MODEL.md §3).
//
//   active ⇄ inactive ⇄ suspended          all three are ENGAGED (occupy a plan seat)
//   active | inactive | suspended → archived      the engagement ends (archive is its own permission — see tutor.policy.js)
//   archived → active | inactive | suspended       REINSTATE: a plan seat is needed again
//
// Who may change a status is decided by the permission, not here (tutor.manage_status / tutor.archive).

const { TUTOR_STATUS: S, OCCUPYING_STATUSES } = require('../models/Tutor');

const TRANSITIONS = Object.freeze({
  [S.ACTIVE]:    Object.freeze([S.INACTIVE, S.SUSPENDED, S.ARCHIVED]),
  [S.INACTIVE]:  Object.freeze([S.ACTIVE, S.SUSPENDED, S.ARCHIVED]),
  [S.SUSPENDED]: Object.freeze([S.ACTIVE, S.INACTIVE, S.ARCHIVED]),
  [S.ARCHIVED]:  Object.freeze([S.ACTIVE, S.INACTIVE, S.SUSPENDED]),
});

const canTransition = (from, to) => Object.hasOwn(TRANSITIONS, from) && TRANSITIONS[from].includes(to);

/** archived → an occupying status: the tutor takes a plan seat again. */
const isReinstatement = (from, to) => from === S.ARCHIVED && OCCUPYING_STATUSES.includes(to);

module.exports = { TRANSITIONS, canTransition, isReinstatement };
