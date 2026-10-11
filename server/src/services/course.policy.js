// server/src/services/course.policy.js
// Shared guards for every course operation: load a course within the caller's tenant, turn an
// authorization decision into the right HTTP error, map database write errors.
//
// Courses are institute-scoped only (no branch): see docs/modules/module-13/DATA_MODEL.md for why.

const Course = require('../models/Course');
const AppError = require('../utils/AppError');
const { decide, REASONS } = require('../authorization/accessContext');
const { parse, objectIdSchema } = require('../validators/course.validator');

/** Load a course the caller's institute owns. Outside the caller's institute ⇒ 404 — ids cannot be probed. */
const loadScopedCourse = async (access, id) => {
  parse(objectIdSchema, id);
  const course = await Course.findOne({ _id: id }).byTenant(access.instituteId).lean();
  if (!course) throw AppError.notFound('Course not found.');
  return course;
};

const assertAllowed = (access, permission) => {
  const decision = decide(access, permission);
  if (decision.allowed) return;
  if (decision.reason === REASONS.OUT_OF_SCOPE) throw AppError.notFound('Course not found.');
  throw AppError.forbidden();
};

const assertNotArchived = (course) => {
  if (course.status === 'archived') throw AppError.conflict('This course is archived and read-only.', { code: 'COURSE_ARCHIVED' });
};

/** Translate MongoDB duplicate-key errors into safe 409s (no index names, ids or values leak). */
const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.courseCode !== undefined) {
      return AppError.conflict('This course code is already used in your institute.', {
        code: 'DUPLICATE_COURSE_CODE',
        errors: { courseCode: 'This course code is already in use.' },
      });
    }
  }
  return err;
};

module.exports = { loadScopedCourse, assertAllowed, assertNotArchived, mapWriteError };
