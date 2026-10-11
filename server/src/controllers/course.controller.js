// server/src/controllers/course.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here.

const courseService = require('../services/course.service');
const courseSubjectService = require('../services/courseSubject.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await courseService.listCourses(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const course = await courseService.getCourse(req.access, req.params.courseId);
  res.status(200).json({ success: true, data: { course } });
});

const create = handle(async (req, res) => {
  const course = await courseService.createCourse(req.access, req.body);
  res.status(201).json({ success: true, message: 'Course created.', data: { course } });
});

const update = handle(async (req, res) => {
  const course = await courseService.updateCourse(req.access, req.params.courseId, req.body);
  res.status(200).json({ success: true, message: 'Course updated.', data: { course } });
});

const archive = handle(async (req, res) => {
  const course = await courseService.archiveCourse(req.access, req.params.courseId, req.body);
  res.status(200).json({ success: true, message: 'Course archived.', data: { course } });
});

const restore = handle(async (req, res) => {
  const course = await courseService.restoreCourse(req.access, req.params.courseId);
  res.status(200).json({ success: true, message: 'Course restored.', data: { course } });
});

// ─── Course ↔ Subject relationship ─────────────────────────────────────────────
const listSubjects = handle(async (req, res) => {
  const data = await courseSubjectService.listCourseSubjects(req.access, req.params.courseId);
  res.status(200).json({ success: true, data });
});

const attachSubject = handle(async (req, res) => {
  const link = await courseSubjectService.attachSubject(req.access, req.params.courseId, req.body);
  res.status(201).json({ success: true, message: 'Subject added to course.', data: { link } });
});

const updateSubjectLink = handle(async (req, res) => {
  const link = await courseSubjectService.updateCourseSubjectLink(req.access, req.params.courseId, req.params.linkId, req.body);
  res.status(200).json({ success: true, message: 'Relationship updated.', data: { link } });
});

const reorderSubjects = handle(async (req, res) => {
  const data = await courseSubjectService.reorderCourseSubjects(req.access, req.params.courseId, req.body);
  res.status(200).json({ success: true, message: 'Syllabus order updated.', data });
});

const detachSubject = handle(async (req, res) => {
  const link = await courseSubjectService.detachSubject(req.access, req.params.courseId, req.params.linkId, req.body);
  res.status(200).json({ success: true, message: 'Subject removed from course.', data: { link } });
});

module.exports = {
  list, get, create, update, archive, restore,
  listSubjects, attachSubject, updateSubjectLink, reorderSubjects, detachSubject,
};
