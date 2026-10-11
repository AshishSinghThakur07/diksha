// server/src/batch/tutorContract.js
// TEMPORARY, DOCUMENTED CONTRACT for "who counts as a tutor", used ONLY until Module 11 (Tutor Management) ships a
// verified domain. At the time this was written, `feature/module-11-tutor-management` has no tutor-specific code on
// any branch — no Tutor model, service, or routes exist anywhere in the repository.
//
// Until then, a "tutor" a batch may assign is: a User, in this institute, who is active, whose canonical role is
// TUTOR, AND who holds an ACTIVE Membership of role TUTOR granting the batch's branch. All four are re-verified here
// on every assignment — never trusted from the request, never cached on the batch.
//
// When Module 11 lands and passes its own verification, this file is the single place to replace: swap the User/
// Membership lookup below for the real Tutor-domain lookup, keep `loadVerifiedTutor`'s signature and 404 semantics
// (a tutor outside the caller's scope must stay indistinguishable from a missing one), and remove this notice. See
// docs/modules/module-12/ARCHITECTURE.md §2.

const User = require('../models/User');
const Membership = require('../models/Membership');
const AppError = require('../utils/AppError');
const { ROLES, toCanonicalRole } = require('../authorization/roles');

/**
 * Resolve and verify a tutor for the given branch. Any failure (not found, wrong role, inactive user, no active
 * TUTOR membership granting this branch) is reported identically as "Tutor not found." — never a 403, so a caller
 * cannot use this endpoint to probe for the existence of a user outside their scope.
 *
 * @param {object} access  AccessContext — only its instituteId is used (tenant scope)
 * @param {{ _id: any }} branch  the batch's branch (already verified to belong to this institute)
 * @param {string} tutorId
 * @returns {Promise<{ id: string, name: string }>}
 */
const loadVerifiedTutor = async (access, branch, tutorId) => {
  const user = await User.findOne({ _id: tutorId, instituteId: access.instituteId, status: 'active' }).lean();
  if (!user || toCanonicalRole(user.role) !== ROLES.TUTOR) throw AppError.notFound('Tutor not found.');

  const membership = await Membership.findOne({
    userId: user._id,
    instituteId: access.instituteId,
    role: ROLES.TUTOR,
    status: 'active',
    branchIds: branch._id,
  })
    .byTenant(access.instituteId)
    .lean();
  if (!membership) throw AppError.notFound('Tutor not found.');

  return { id: String(user._id), name: user.fullName };
};

module.exports = { loadVerifiedTutor };
