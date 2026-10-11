// server/src/student/lifecycle.js
// The student status lifecycle: the ONLY place that defines which status changes are legal (docs/modules/module-09/DATA_MODEL.md §3).
//
//   active ⇄ inactive ⇄ suspended          still ENROLLED (one open enrollment, one plan seat) in all three
//   active | inactive | suspended → withdrawn            the enrollment ENDS (withdrawn)
//   active → completed                                    the enrollment ENDS (completed)
//   completed | withdrawn → active                        REINSTATE: a new enrollment opens and a plan seat is needed again
//
// Who may change a status is decided by the permission, not here (student.manage_status).

const { STUDENT_STATUS: S, OCCUPYING_STATUSES, ENDED_STATUSES } = require('../models/Student');

const TRANSITIONS = Object.freeze({
  [S.ACTIVE]:    Object.freeze([S.INACTIVE, S.SUSPENDED, S.COMPLETED, S.WITHDRAWN]),
  [S.INACTIVE]:  Object.freeze([S.ACTIVE, S.SUSPENDED, S.WITHDRAWN]),
  [S.SUSPENDED]: Object.freeze([S.ACTIVE, S.INACTIVE, S.WITHDRAWN]),
  [S.COMPLETED]: Object.freeze([S.ACTIVE]),
  [S.WITHDRAWN]: Object.freeze([S.ACTIVE]),
});

const canTransition = (from, to) => Object.hasOwn(TRANSITIONS, from) && TRANSITIONS[from].includes(to);

/** completed / withdrawn → active: the student takes a plan seat again and a new enrollment opens. */
const isReinstatement = (from, to) => ENDED_STATUSES.includes(from) && OCCUPYING_STATUSES.includes(to);

/** enrolled → completed / withdrawn: the open enrollment is closed with that reason. */
const endsEnrollment = (from, to) => OCCUPYING_STATUSES.includes(from) && ENDED_STATUSES.includes(to);

module.exports = { TRANSITIONS, canTransition, isReinstatement, endsEnrollment };
