// server/src/services/course.dto.js
// The only shape in which a course leaves the server. Derived/internal fields (createdBy, updatedBy,
// archivedBy, __v) are never serialized. `permissions` tells the UI which actions to offer — a
// convenience, never a boundary.

const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { COURSE_STATUS } = require('../models/Course');

const toCourseDTO = (course, access) => {
  const archived = course.status === COURSE_STATUS.ARCHIVED;
  const may = (permission) => !archived && decide(access, permission).allowed;

  return {
    id: String(course._id),
    name: course.name,
    courseCode: course.courseCode,
    description: course.description || '',
    level: course.level || null,
    duration: course.duration || '',
    status: course.status,
    archived,
    archivedAt: course.archivedAt || null,
    createdAt: course.createdAt,
    updatedAt: course.updatedAt,
    permissions: {
      update: may(PERMISSIONS.COURSE_UPDATE),
      archive: !archived && decide(access, PERMISSIONS.COURSE_ARCHIVE).allowed,
      manageSubjects: may(PERMISSIONS.COURSE_MANAGE_SUBJECTS),
    },
  };
};

const toCourseListItem = (course) => ({
  id: String(course._id),
  name: course.name,
  courseCode: course.courseCode,
  level: course.level || null,
  duration: course.duration || '',
  status: course.status,
  archived: course.status === COURSE_STATUS.ARCHIVED,
  updatedAt: course.updatedAt,
});

module.exports = { toCourseDTO, toCourseListItem };
