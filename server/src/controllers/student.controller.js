// server/src/controllers/student.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here, and nothing about the institute, role or branch is read from the request.

const studentService = require('../services/student.service');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await studentService.listStudents(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const student = await studentService.getStudent(req.access, req.params.studentId);
  res.status(200).json({ success: true, data: { student } });
});

const create = handle(async (req, res) => {
  const student = await studentService.createStudent(req.access, req.body);
  res.status(201).json({ success: true, message: 'Student admitted.', data: { student } });
});

const update = handle(async (req, res) => {
  const student = await studentService.updateStudent(req.access, req.params.studentId, req.body);
  res.status(200).json({ success: true, message: 'Student updated.', data: { student } });
});

const changeStatus = handle(async (req, res) => {
  const student = await studentService.changeStudentStatus(req.access, req.params.studentId, req.body);
  res.status(200).json({ success: true, message: 'Student status updated.', data: { student } });
});

const archive = handle(async (req, res) => {
  const student = await studentService.archiveStudent(req.access, req.params.studentId, req.body);
  res.status(200).json({ success: true, message: 'Student archived.', data: { student } });
});

module.exports = { list, get, create, update, changeStatus, archive };
