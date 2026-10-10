// tests/helpers/world.js
// A small, fully-populated multi-tenant world used by the API and security tests.
//
//   Institute A: branches a1 (head office), a2, a3
//     ownerA (INSTITUTE_ADMIN), adminA1 (BRANCH_ADMIN → a1), adminA2 (BRANCH_ADMIN → a2),
//     adminNoBranch (BRANCH_ADMIN, no membership), tutorA1 (TUTOR → a1), studentA1, parentA1
//   Institute B: branches b1 (head office), b2
//     ownerB, adminB1 (→ b1)
//   Platform: superAdmin (home institute = P)
//
// Roles use the legacy `User.role` vocabulary exactly as the rest of the app stores them.

const f = require('./factories');

/**
 * @param {{ subscriptions?: boolean }} [options]
 *   subscriptions: give institutes A, B and the platform an ACTIVE subscription on a roomy plan (`w.basePlan`). Tests about
 *   branches and other tenant features need it because creating things is gated by the plan; subscription tests leave it off
 *   so they can start from "no subscription".
 */
const build = async ({ subscriptions = false } = {}) => {
  const A = await f.createInstitute({ name: 'Institute A', slug: 'institute-a' });
  const B = await f.createInstitute({ name: 'Institute B', slug: 'institute-b' });
  const P = await f.createInstitute({ name: 'Platform', slug: 'platform' });

  const a1 = await f.createBranch(A._id, { name: 'A Main', code: 'MAIN', slug: 'a-main', isHeadOffice: true });
  const a2 = await f.createBranch(A._id, { name: 'A North', code: 'NORTH', slug: 'a-north' });
  const a3 = await f.createBranch(A._id, { name: 'A South', code: 'SOUTH', slug: 'a-south' });
  const b1 = await f.createBranch(B._id, { name: 'B Main', code: 'MAIN', slug: 'b-main', isHeadOffice: true });
  const b2 = await f.createBranch(B._id, { name: 'B East', code: 'EAST', slug: 'b-east' });

  const ownerA = await f.createUser(A._id, 'owner');
  const adminA1 = await f.createUser(A._id, 'admin');
  const adminA2 = await f.createUser(A._id, 'admin');
  const adminNoBranch = await f.createUser(A._id, 'admin');
  const tutorA1 = await f.createUser(A._id, 'teacher');
  const studentA1 = await f.createUser(A._id, 'student');
  const parentA1 = await f.createUser(A._id, 'parent');
  const ownerB = await f.createUser(B._id, 'owner');
  const adminB1 = await f.createUser(B._id, 'admin');
  const superAdmin = await f.createUser(P._id, 'super_admin');

  await f.createMembership(adminA1._id, A._id, 'BRANCH_ADMIN', [a1._id]);
  await f.createMembership(adminA2._id, A._id, 'BRANCH_ADMIN', [a2._id]);
  await f.createMembership(tutorA1._id, A._id, 'TUTOR', [a1._id]);
  await f.createMembership(studentA1._id, A._id, 'STUDENT', [a1._id]);
  await f.createMembership(parentA1._id, A._id, 'PARENT', [a1._id]);
  await f.createMembership(adminB1._id, B._id, 'BRANCH_ADMIN', [b1._id]);

  let basePlan = null;
  if (subscriptions) {
    basePlan = await f.createPlan({ name: 'World plan', code: 'WORLD_BASE' }, { 'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null });
    for (const institute of [A, B, P]) await f.provisionSubscription(institute._id, basePlan);
  }

  return {
    A, B, P, basePlan,
    a1, a2, a3, b1, b2,
    ownerA, adminA1, adminA2, adminNoBranch, tutorA1, studentA1, parentA1,
    ownerB, adminB1, superAdmin,
  };
};

module.exports = { build };
