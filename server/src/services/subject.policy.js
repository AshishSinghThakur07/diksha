// server/src/services/subject.policy.js
// Shared guards for every subject operation. Mirrors course.policy.js.

const Subject = require('../models/Subject');
const AppError = require('../utils/AppError');
const { decide, REASONS } = require('../authorization/accessContext');
const { parse, objectIdSchema } = require('../validators/subject.validator');

const loadScopedSubject = async (access, id) => {
  parse(objectIdSchema, id);
  const subject = await Subject.findOne({ _id: id }).byTenant(access.instituteId).lean();
  if (!subject) throw AppError.notFound('Subject not found.');
  return subject;
};

const assertAllowed = (access, permission) => {
  const decision = decide(access, permission);
  if (decision.allowed) return;
  if (decision.reason === REASONS.OUT_OF_SCOPE) throw AppError.notFound('Subject not found.');
  throw AppError.forbidden();
};

const assertNotArchived = (subject) => {
  if (subject.status === 'archived') throw AppError.conflict('This subject is archived and read-only.', { code: 'SUBJECT_ARCHIVED' });
};

const mapWriteError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.subjectCode !== undefined) {
      return AppError.conflict('This subject code is already used in your institute.', {
        code: 'DUPLICATE_SUBJECT_CODE',
        errors: { subjectCode: 'This subject code is already in use.' },
      });
    }
  }
  return err;
};

module.exports = { loadScopedSubject, assertAllowed, assertNotArchived, mapWriteError };
