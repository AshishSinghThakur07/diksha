// server/src/batch/tutorContract.js
// Resolves and verifies a Module 11 Tutor record for a branch before assigning them to a batch.
//
// A tutor a batch may assign must be:
//   1. a Tutor record in this institute (`byTenant(access.instituteId)`)
//   2. currently active and not archived (`status === 'active'`, `archivedAt === null`)
//   3. explicitly assigned to the batch's branch via `TutorBranchAssignment`
//
// Any failure (not found, wrong institute, inactive/suspended/archived, or not assigned to this branch) is reported
// identically as 404 ("Tutor not found.") — never a 403, so a caller cannot probe ids outside their scope.

const Tutor = require('../models/Tutor');
const { TUTOR_STATUS } = require('../models/Tutor');
const TutorBranchAssignment = require('../models/TutorBranchAssignment');
const { fullName } = require('../services/tutor.dto');
const AppError = require('../utils/AppError');

/**
 * Resolve and verify a tutor for the given branch.
 *
 * @param {object} access  AccessContext — only its instituteId is used (tenant scope)
 * @param {{ _id: any }} branch  the batch's branch (already verified to belong to this institute)
 * @param {string} tutorId
 * @returns {Promise<{ id: string, name: string }>}
 */
const loadVerifiedTutor = async (access, branch, tutorId) => {
  const tutor = await Tutor.findOne({ _id: tutorId, status: TUTOR_STATUS.ACTIVE, archivedAt: null })
    .byTenant(access.instituteId)
    .lean();
  if (!tutor) throw AppError.notFound('Tutor not found.');

  const assigned = await TutorBranchAssignment.exists({ tutorId: tutor._id, branchId: branch._id })
    .byTenant(access.instituteId);
  if (!assigned) throw AppError.notFound('Tutor not found.');

  return { id: String(tutor._id), name: fullName(tutor) };
};

module.exports = { loadVerifiedTutor };
