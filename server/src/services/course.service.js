// server/src/services/course.service.js
// Course catalog business logic. Route → Controller → Service → Model → MongoDB
//
// Every exported function takes the AccessContext first and authorizes before touching data:
//   1. the role holds the permission at all                 (403)
//   2. the course exists inside the caller's institute        (404 otherwise — existence is never confirmed)
//   3. the record is not archived                             (409, for writes)
//   4. input validation                                       (400)
//   5. the write                                               (409 on a duplicate code)
//
// A course's institute comes from the session, never from the request. Archiving is soft (status=archived);
// nothing is ever hard-deleted, so a course referenced elsewhere (e.g. by a CourseSubject link) never dangles.

const Course = require('../models/Course');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { toCourseDTO, toCourseListItem } = require('./course.dto');
const { loadScopedCourse, assertAllowed, assertNotArchived, mapWriteError } = require('./course.policy');
const { parse, createCourseSchema, updateCourseSchema, archiveSchema, listQuerySchema } = require('../validators/course.validator');

const SORTS = {
  name:          { name: 1 },
  '-name':       { name: -1 },
  courseCode:    { courseCode: 1 },
  '-courseCode': { courseCode: -1 },
  createdAt:     { createdAt: 1 },
  '-createdAt':  { createdAt: -1 },
};

const listCourses = async (access, query = {}) => {
  assertAllowed(access, PERMISSIONS.COURSE_READ);
  const { search, status, sort, page, limit } = parse(listQuerySchema, query);

  const and = [];
  if (status) and.push({ status });
  if (search) and.push({ $text: { $search: search } });
  const filter = and.length ? { $and: and } : {};

  const [courses, total] = await Promise.all([
    Course.find(filter).byTenant(access.instituteId).sort({ ...SORTS[sort], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Course.countDocuments(filter).byTenant(access.instituteId),
  ]);

  return {
    courses: courses.map(toCourseListItem),
    pagination: { total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) },
  };
};

const getCourse = async (access, id) => {
  assertAllowed(access, PERMISSIONS.COURSE_READ);
  const course = await loadScopedCourse(access, id);
  return toCourseDTO(course, access);
};

const createCourse = async (access, body) => {
  assertAllowed(access, PERMISSIONS.COURSE_CREATE);
  const input = parse(createCourseSchema, body);

  let created;
  try {
    created = await Course.create({
      instituteId: access.instituteId,
      createdBy: access.userId,
      updatedBy: access.userId,
      name: input.name,
      courseCode: input.courseCode,
      description: input.description || '',
      level: input.level || null,
      duration: input.duration || '',
      status: 'active',
    });
  } catch (err) {
    throw mapWriteError(err);
  }

  return toCourseDTO(created.toObject(), access);
};

const updateCourse = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.COURSE_UPDATE);
  const course = await loadScopedCourse(access, id);
  assertNotArchived(course);
  const input = parse(updateCourseSchema, body);

  const $set = { ...input, updatedBy: access.userId };
  let updated;
  try {
    updated = await Course.findOneAndUpdate({ _id: course._id, status: { $ne: 'archived' } }, { $set }, { new: true, runValidators: true })
      .byTenant(access.instituteId)
      .lean();
  } catch (err) {
    throw mapWriteError(err);
  }
  if (!updated) throw AppError.conflict('This course was changed by someone else. Reload and try again.', { code: 'STALE_COURSE' });

  return toCourseDTO(updated, access);
};

/** Archive — soft only. A CourseSubject link that references this course is never deleted or dangled. */
const archiveCourse = async (access, id, body) => {
  assertAllowed(access, PERMISSIONS.COURSE_ARCHIVE);
  const course = await loadScopedCourse(access, id);
  assertNotArchived(course);
  parse(archiveSchema, body);

  const updated = await Course.findOneAndUpdate(
    { _id: course._id, status: { $ne: 'archived' } },
    { $set: { status: 'archived', archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This course was changed by someone else. Reload and try again.', { code: 'STALE_COURSE' });

  return toCourseDTO(updated, access);
};

const restoreCourse = async (access, id) => {
  assertAllowed(access, PERMISSIONS.COURSE_ARCHIVE);
  const course = await loadScopedCourse(access, id);
  if (course.status !== 'archived') throw AppError.conflict('Only an archived course can be restored.', { code: 'NOT_ARCHIVED' });

  const updated = await Course.findOneAndUpdate(
    { _id: course._id, status: 'archived' },
    { $set: { status: 'active', archivedAt: null, archivedBy: null, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.conflict('This course was changed by someone else. Reload and try again.', { code: 'STALE_COURSE' });

  return toCourseDTO(updated, access);
};

module.exports = { listCourses, getCourse, createCourse, updateCourse, archiveCourse, restoreCourse };
