// server/src/controllers/attendance.controller.js
// Thin HTTP controller for /api/attendance.

const attendanceService = require('../services/attendance.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const createSession = handle(async (req, res) => {
  const session = await attendanceService.createSession(req.access, req.body);
  res.status(201).json({ success: true, message: 'Attendance session created.', data: { session } });
});

const listSessions = handle(async (req, res) => {
  const data = await attendanceService.listSessions(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getSession = handle(async (req, res) => {
  const data = await attendanceService.getSession(req.access, req.params.id);
  res.status(200).json({ success: true, data });
});

const updateSession = handle(async (req, res) => {
  const session = await attendanceService.updateSession(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, message: 'Attendance session updated.', data: { session } });
});

const deleteSession = handle(async (req, res) => {
  const data = await attendanceService.deleteSession(req.access, req.params.id);
  res.status(200).json({ success: true, message: 'Attendance session deleted.', data });
});

const bulkMark = handle(async (req, res) => {
  const session = await attendanceService.bulkMarkRecords(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, message: 'Attendance marked successfully.', data: { session } });
});

const updateRecord = handle(async (req, res) => {
  const session = await attendanceService.updateSingleRecord(
    req.access,
    req.params.id,
    req.params.recordId,
    req.body
  );
  res.status(200).json({ success: true, message: 'Attendance record updated.', data: { session } });
});

const getByBatch = handle(async (req, res) => {
  const data = await attendanceService.getBatchAttendance(req.access, req.params.batchId, req.query);
  res.status(200).json({ success: true, data });
});

const getByStudent = handle(async (req, res) => {
  const data = await attendanceService.getStudentAttendanceByAdmin(req.access, req.params.studentId, req.query);
  res.status(200).json({ success: true, data });
});

const getMyStudent = handle(async (req, res) => {
  const data = await attendanceService.getMyStudentAttendance(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getMyParentChildren = handle(async (req, res) => {
  const data = await attendanceService.getMyParentChildrenAttendance(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getMyTeacher = handle(async (req, res) => {
  const data = await attendanceService.getMyTeacherAttendance(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getAnalytics = handle(async (req, res) => {
  const data = await attendanceService.getAnalytics(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getReports = handle(async (req, res) => {
  const data = await attendanceService.getReports(req.access, req.query);
  res.status(200).json({ success: true, data });
});

module.exports = {
  createSession,
  listSessions,
  getSession,
  updateSession,
  deleteSession,
  bulkMark,
  updateRecord,
  getByBatch,
  getByStudent,
  getMyStudent,
  getMyParentChildren,
  getMyTeacher,
  getAnalytics,
  getReports,
};
