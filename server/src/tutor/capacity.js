// server/src/tutor/capacity.js
// The plan limit for tutors (`tutors.max`), enforced on the SERVER at every path that adds a seat: creating a tutor and reinstating an
// archived one. Permission says WHO may do it; the entitlement says how many the plan allows. Both must pass.
//
// `tutors.max` was already reserved by Module 07 (subscription/catalog.js) with meter name `tutors`. Sprint 08 replaces the INTERIM meter
// (which counted `User` accounts with role `teacher`) with a real count of `Tutor` records — see subscription/usage.js. This module's own
// logic does not change when that happens; it only ever asks the gating layer "is there room," never the meter directly.
//
// Two steps, because a check followed by a write is not atomic and concurrent requests could all pass the check:
//   1. assertTutorCapacity            before the write: refuses early with a clear message (nothing is written)
//   2. enforceTutorLimitAfterWrite    after the write: every writer counts again once its own record is stored and undoes it when the total is
//      over the limit. The writer that stores LAST sees every survivor, so the surviving set can never exceed the limit — even under a race. The
//      price: simultaneous writers at the boundary may all be refused (a retry then succeeds). The same pattern as students (student/capacity.js)
//      and branches (branch.service.js).

const AppError = require('../utils/AppError');
const { checkLimit, assertCapacity, contextFor, getLimit, planLimitError } = require('../subscription/gating');
const { getUsage } = require('../subscription/usage');

const KEY = 'tutors.max';

/** Before the write. A plan with a limit of 0 does not include tutor management at all — say so, rather than "limit reached". */
const assertTutorCapacity = async (access) => {
  const result = await checkLimit(access, KEY, { requested: 1 });
  if (result.allowed) return result;
  if (result.reason === 'PLAN_LIMIT_REACHED' && result.limit === 0) {
    throw AppError.forbidden('Tutor management is not included in your current plan.', {
      code: 'PLAN_LIMIT_REACHED',
      details: { key: KEY, limit: 0, used: result.used, requested: 1 },
    });
  }
  return assertCapacity(access, KEY, 1); // throws the right error for every other reason (no subscription, paused, usage unknown, limit reached)
};

/**
 * After the write. `rollback` removes / reverts exactly what this request just wrote.
 * @param {object} access
 * @param {() => Promise<void>} rollback
 */
const enforceTutorLimitAfterWrite = async (access, rollback) => {
  const limit = getLimit(await contextFor(access), KEY);
  if (limit === null) return;
  const count = await getUsage(access.instituteId, 'tutors');
  if (count === null || count > limit) {
    await rollback();
    if (count === null) throw AppError.forbidden('We could not verify your current usage. Please try again later.', { code: 'USAGE_UNKNOWN' });
    throw planLimitError(KEY, limit, count - 1, 1);
  }
};

module.exports = { TUTOR_LIMIT_KEY: KEY, assertTutorCapacity, enforceTutorLimitAfterWrite };
