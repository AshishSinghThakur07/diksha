// server/src/subscription/planLifecycle.js
// Plan lifecycle — the only place plan status rules live.
//
//   inactive ──activate──► active ──deactivate──► inactive
//   inactive | active ──archive──► archived (terminal)
//
// inactive: not offered; existing subscriptions keep working.   active: offered and assignable.
// archived: retained for history, never offered again. Plans are never deleted.

const { PLAN_STATUS } = require('./constants');

const PLAN_ACTIONS = Object.freeze({
  activate:   Object.freeze({ from: [PLAN_STATUS.INACTIVE], to: PLAN_STATUS.ACTIVE, verb: 'activated' }),
  deactivate: Object.freeze({ from: [PLAN_STATUS.ACTIVE], to: PLAN_STATUS.INACTIVE, verb: 'deactivated' }),
  archive:    Object.freeze({ from: [PLAN_STATUS.ACTIVE, PLAN_STATUS.INACTIVE], to: PLAN_STATUS.ARCHIVED, verb: 'archived' }),
});

const canTransitionPlan = (action, currentStatus) =>
  Object.hasOwn(PLAN_ACTIONS, action) && PLAN_ACTIONS[action].from.includes(currentStatus);

module.exports = { PLAN_ACTIONS, canTransitionPlan };
