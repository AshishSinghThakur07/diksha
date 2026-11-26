// server/src/controllers/timetable.controller.js
// Thin HTTP controller for /api/timetables

const timetableService = require('../services/timetable.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const create = handle(async (req, res) => {
  const timetable = await timetableService.createTimetable(req.access, req.body);
  res.status(201).json({ success: true, message: 'Timetable entry created.', data: { timetable } });
});

const list = handle(async (req, res) => {
  const data = await timetableService.listTimetables(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const timetable = await timetableService.getTimetable(req.access, req.params.id);
  res.status(200).json({ success: true, data: { timetable } });
});

const update = handle(async (req, res) => {
  const timetable = await timetableService.updateTimetable(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, message: 'Timetable entry updated.', data: { timetable } });
});

const remove = handle(async (req, res) => {
  const data = await timetableService.deleteTimetable(req.access, req.params.id);
  res.status(200).json({ success: true, message: 'Timetable entry deleted.', data });
});

const conflicts = handle(async (req, res) => {
  const data = await timetableService.checkConflicts(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getByBatch = handle(async (req, res) => {
  const data = await timetableService.getBatchTimetable(req.access, req.params.batchId);
  res.status(200).json({ success: true, data });
});

const getByTeacher = handle(async (req, res) => {
  const data = await timetableService.getTeacherTimetable(req.access, req.params.teacherId);
  res.status(200).json({ success: true, data });
});

const getMyTeacher = handle(async (req, res) => {
  const data = await timetableService.getMyTeacherTimetable(req.access);
  res.status(200).json({ success: true, data });
});

const getMyStudent = handle(async (req, res) => {
  const data = await timetableService.getMyStudentTimetable(req.access);
  res.status(200).json({ success: true, data });
});

const getMyParentChildren = handle(async (req, res) => {
  const data = await timetableService.getMyParentChildrenTimetables(req.access);
  res.status(200).json({ success: true, data });
});

module.exports = {
  create,
  list,
  get,
  update,
  remove,
  conflicts,
  getByBatch,
  getByTeacher,
  getMyTeacher,
  getMyStudent,
  getMyParentChildren,
};
