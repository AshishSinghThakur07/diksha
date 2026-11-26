// server/src/services/courseSubject.service.js
// The Course ↔ Subject relationship: attach, reorder, edit metadata, detach (soft), and list a course's
// syllabus. Every operation is scoped to the caller's institute and requires course.manage_subjects for a
// write, course.read for a read — a subject on its own is read with subject.read.
//
// Safe archival: detach never deletes a CourseSubject document; it sets status=archived. The active-only
// unique index on (courseId, subjectId) means the same pair can be re-attached later as a new active row
// without colliding with the archived one — see models/CourseSubject.js.

const CourseSubject = require('../models/CourseSubject');
const Subject = require('../models/Subject');
const AppError = require('../utils/AppError');
const clock = require('../subscription/clock');
const { PERMISSIONS } = require('../authorization/permissions');
const { loadScopedCourse, assertAllowed: assertCourseAllowed, assertNotArchived: assertCourseNotArchived } = require('./course.policy');
const { loadScopedSubject } = require('./subject.policy');
const { toSubjectListItem } = require('./subject.dto');
const {
  parse, attachSubjectSchema, updateLinkSchema, reorderSchema, detachSchema, objectIdSchema,
} = require('../validators/courseSubject.validator');

const toLinkDTO = (link, subject) => ({
  id: String(link._id),
  courseId: String(link.courseId),
  subjectId: String(link.subjectId),
  subject: subject ? toSubjectListItem(subject) : null,
  order: link.order,
  metadata: {
    weeklyHours: link.metadata && link.metadata.weeklyHours !== null && link.metadata.weeklyHours !== undefined ? link.metadata.weeklyHours : null,
    weightage: link.metadata && link.metadata.weightage !== null && link.metadata.weightage !== undefined ? link.metadata.weightage : null,
    notes: (link.metadata && link.metadata.notes) || '',
  },
  status: link.status,
  createdAt: link.createdAt,
  updatedAt: link.updatedAt,
});

/** The syllabus of one course: its active links, in order, each carrying the subject it points to. */
const listCourseSubjects = async (access, courseId) => {
  assertCourseAllowed(access, PERMISSIONS.COURSE_READ);
  const course = await loadScopedCourse(access, courseId);

  const links = await CourseSubject.find({ courseId: course._id, status: 'active' })
    .byTenant(access.instituteId)
    .sort({ order: 1 })
    .lean();
  const subjectIds = [...new Set(links.map((l) => String(l.subjectId)))];
  const subjects = subjectIds.length
    ? await Subject.find({ _id: { $in: subjectIds } }).byTenant(access.instituteId).lean()
    : [];
  const subjectMap = new Map(subjects.map((s) => [String(s._id), s]));

  return { course: { id: String(course._id), name: course.name, courseCode: course.courseCode }, subjects: links.map((l) => toLinkDTO(l, subjectMap.get(String(l.subjectId)))) };
};

/** Attach a subject to a course. Duplicate (same active course+subject pair) ⇒ 409. */
const attachSubject = async (access, courseId, body) => {
  assertCourseAllowed(access, PERMISSIONS.COURSE_MANAGE_SUBJECTS);
  const course = await loadScopedCourse(access, courseId);
  assertCourseNotArchived(course);
  const input = parse(attachSubjectSchema, body);

  const subject = await loadScopedSubject(access, input.subjectId); // 404 outside the caller's institute
  if (subject.status === 'archived') {
    throw AppError.conflict('An archived subject cannot be attached to a course.', { code: 'SUBJECT_ARCHIVED' });
  }

  const existingActive = await CourseSubject.findOne({ courseId: course._id, subjectId: subject._id, status: 'active' })
    .byTenant(access.instituteId)
    .lean();
  if (existingActive) {
    throw AppError.conflict('This subject is already part of this course.', { code: 'DUPLICATE_RELATIONSHIP' });
  }

  let order = input.order;
  if (order === undefined) {
    const last = await CourseSubject.findOne({ courseId: course._id, status: 'active' })
      .byTenant(access.instituteId)
      .sort({ order: -1 })
      .lean();
    order = last ? last.order + 1 : 1;
  } else {
    const clash = await CourseSubject.findOne({ courseId: course._id, order, status: 'active' }).byTenant(access.instituteId).lean();
    if (clash) throw AppError.conflict(`Position ${order} is already taken in this course's syllabus.`, { code: 'ORDER_TAKEN' });
  }

  // Re-use a previously archived link for the same pair instead of leaving an orphaned duplicate row.
  const archived = await CourseSubject.findOne({ courseId: course._id, subjectId: subject._id, status: 'archived' })
    .byTenant(access.instituteId);

  let link;
  try {
    if (archived) {
      archived.set({
        order,
        metadata: input.metadata || {},
        status: 'active',
        archivedAt: null,
        archivedBy: null,
        updatedBy: access.userId,
      });
      link = await archived.save();
    } else {
      link = await CourseSubject.create({
        instituteId: access.instituteId,
        courseId: course._id,
        subjectId: subject._id,
        order,
        metadata: input.metadata || {},
        status: 'active',
        createdBy: access.userId,
        updatedBy: access.userId,
      });
    }
  } catch (err) {
    if (err && err.code === 11000) throw AppError.conflict('This subject is already part of this course, or that position is taken.', { code: 'DUPLICATE_RELATIONSHIP' });
    throw err;
  }

  return toLinkDTO(link.toObject(), subject);
};

/** Edit a link's order and/or metadata (not its course/subject — detach and re-attach for that). */
const updateCourseSubjectLink = async (access, courseId, linkId, body) => {
  assertCourseAllowed(access, PERMISSIONS.COURSE_MANAGE_SUBJECTS);
  const course = await loadScopedCourse(access, courseId);
  assertCourseNotArchived(course);
  parse(objectIdSchema, linkId);
  const input = parse(updateLinkSchema, body);

  const link = await CourseSubject.findOne({ _id: linkId, courseId: course._id, status: 'active' }).byTenant(access.instituteId);
  if (!link) throw AppError.notFound('Course-subject relationship not found.');

  if (input.order !== undefined && input.order !== link.order) {
    const clash = await CourseSubject.findOne({ courseId: course._id, order: input.order, status: 'active', _id: { $ne: link._id } })
      .byTenant(access.instituteId)
      .lean();
    if (clash) throw AppError.conflict(`Position ${input.order} is already taken in this course's syllabus.`, { code: 'ORDER_TAKEN' });
    link.order = input.order;
  }
  if (input.metadata !== undefined) {
    link.metadata = { ...link.metadata.toObject?.() || link.metadata, ...input.metadata };
  }
  link.updatedBy = access.userId;
  await link.save();

  const subject = await Subject.findOne({ _id: link.subjectId }).byTenant(access.instituteId).lean();
  return toLinkDTO(link.toObject(), subject);
};

/**
 * Reorder every active subject of a course in one shot: `order` names the new 1..N sequence of
 * subjectIds. Rejects an order that does not name exactly the course's current active subjects (no
 * partial reorder, no silently dropping one) and any set that would collide with itself.
 */
const reorderCourseSubjects = async (access, courseId, body) => {
  assertCourseAllowed(access, PERMISSIONS.COURSE_MANAGE_SUBJECTS);
  const course = await loadScopedCourse(access, courseId);
  assertCourseNotArchived(course);
  const input = parse(reorderSchema, body);

  const links = await CourseSubject.find({ courseId: course._id, status: 'active' }).byTenant(access.instituteId);
  const bySubject = new Map(links.map((l) => [String(l.subjectId), l]));

  const requested = new Set(input.order);
  if (requested.size !== input.order.length) {
    throw AppError.badRequest('A subject cannot appear more than once in the order.', { code: 'VALIDATION_ERROR' });
  }
  if (requested.size !== bySubject.size || [...requested].some((id) => !bySubject.has(id))) {
    throw AppError.conflict("The order must name exactly this course's current subjects.", { code: 'ORDER_MISMATCH' });
  }

  // Two-phase write (temporary offset, then final) so the unique (courseId, order) index is never
  // violated by an intermediate state while subjects swap positions.
  const OFFSET = 1_000_000;
  await Promise.all(input.order.map((subjectId, i) =>
    CourseSubject.updateOne({ _id: bySubject.get(subjectId)._id }, { $set: { order: OFFSET + i + 1, updatedBy: access.userId } }).byTenant(access.instituteId)
  ));
  await Promise.all(input.order.map((subjectId, i) =>
    CourseSubject.updateOne({ _id: bySubject.get(subjectId)._id }, { $set: { order: i + 1 } }).byTenant(access.instituteId)
  ));

  return listCourseSubjects(access, courseId);
};

/** Detach — soft only. The link's history (who attached it, when) is preserved, never deleted. */
const detachSubject = async (access, courseId, linkId, body) => {
  assertCourseAllowed(access, PERMISSIONS.COURSE_MANAGE_SUBJECTS);
  const course = await loadScopedCourse(access, courseId);
  assertCourseNotArchived(course);
  parse(objectIdSchema, linkId);
  parse(detachSchema, body);

  const updated = await CourseSubject.findOneAndUpdate(
    { _id: linkId, courseId: course._id, status: 'active' },
    { $set: { status: 'archived', archivedAt: clock.now(), archivedBy: access.userId, updatedBy: access.userId } },
    { new: true, runValidators: true }
  )
    .byTenant(access.instituteId)
    .lean();
  if (!updated) throw AppError.notFound('Course-subject relationship not found.');

  return toLinkDTO(updated, null);
};

module.exports = {
  listCourseSubjects,
  attachSubject,
  updateCourseSubjectLink,
  reorderCourseSubjects,
  detachSubject,
};
