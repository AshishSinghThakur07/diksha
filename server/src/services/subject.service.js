// server/src/services/subject.service.js
// Subject catalog business logic. Mirrors course.service.js.

const Subject = require('../models/Subject');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { toSubjectDTO, toSubjectListItem } = require('./subject.dto');
const { loadScopedSubject, assertAllowed, assertNotArchived, mapWriteError } = require('./subject.policy');
const { parse, createSubjectSchema, updateSubjectSchema, archiveSchema, listQuerySchema } = require('../validators/subject.validator');

const SORTS = {
  name:           { name: 1 },
  '-name':        { name: -1 },
  subjectCode:    { subjectCode: 1 },
  '-subjectCode': { subjectCode: -1 },
  createdAt:      { createdAt: 1 },
  '-createdAt':   { createdAt: -1 },
};

const listSubjects = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_READ);
  const { search, status, sort, page, limit } = parse(listQuerySchema, query);

  const and = [];
  if (status) and.push({ status });
  if (search) and.push({ $text: { $search: search } });
  const filter = and.length ? { $and: and } : {};

  const [subjects, total] = await Promise.all([
    Subject.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Subject.countDocuments(filter).byTenant(access.instituteId),
  ]);

  return {
    subjects: subjects.map(toSubjectListItem),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getSubject = async (access, id) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_READ);
  const subject = await loadScopedSubject(access, id);
  return toSubjectDTO(subject, access);
};

const createSubject = async (access, body) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_CREATE);
  const input = parse(createSubjectSchema, body);

  let created;
  try {
    created = await Subject.create({
      instituteId: access.instituteId,
      createdBy: access.userId,
      updatedBy: access.userId,
      name: input.name,
      subjectCode: input.subjectCode,
      description: input.description || '',
      status: 'active',
    });
  } catch (err) {
    throw mapWriteError(err);
  }

  return toSubjectDTO(created.toObject(), access);
};

const updateSubject = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_UPDATE);
  const subject = await loadScopedSubject(access, id);
  assertNotArchived(subject);
  const input = parse(updateSubjectSchema, body);

  const $set = { ...input, updatedBy: access.userId };
  let updated;
  try {
    updated = await Subject.findOneAndUpdate({ _id: subject._id, status: { $ne: 'archived' } }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw AppError.conflict('This subject was changed by someone else. Reload and try again.', { code: 'STALE_SUBJECT' });

  return toSubjectDTO(updated, access);
};

/** Archive — soft only. A CourseSubject link that references this subject is never deleted or dangled. */
const archiveSubject = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_ARCHIVE);
  const subject = await loadScopedSubject(access, id);
  assertNotArchived(subject);
  parse(archiveSchema, body);

  const updated = await Subject.findOneAndUpdate(
    { _id: subject._id, status: { $ne: 'archived' } },
    { $set: { status: 'archived', archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This subject was changed by someone else. Reload and try again.', { code: 'STALE_SUBJECT' });

  return toSubjectDTO(updated, access);
};

const restoreSubject = async (access, id) => {
  assertAllowed(access, PERMISSIONS.SUBJECT_ARCHIVE);
  const subject = await loadScopedSubject(access, id);
  if (subject.status !== 'archived') throw AppError.conflict('Only an archived subject can be restored.', { code: 'NOT_ARCHIVED' });

  const updated = await Subject.findOneAndUpdate(
    { _id: subject._id, status: 'archived' },
    { $set: { status: 'active', archivedAt: null, archivedBy: null, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This subject was changed by someone else. Reload and try again.', { code: 'STALE_SUBJECT' });

  return toSubjectDTO(updated, access);
};

module.exports = { listSubjects, getSubject, createSubject, updateSubject, archiveSubject, restoreSubject };
