// server/src/controllers/batch.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here, and nothing about the institute, role or branch is read from the request.

const batchService = require('../services/batch.service');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await batchService.listBatches(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const batch = await batchService.getBatch(req.access, req.params.batchId);
  res.status(200).json({ success: true, data: { batch } });
});

const create = handle(async (req, res) => {
  const batch = await batchService.createBatch(req.access, req.body);
  res.status(201).json({ success: true, message: 'Batch created.', data: { batch } });
});

const update = handle(async (req, res) => {
  const batch = await batchService.updateBatch(req.access, req.params.batchId, req.body);
  res.status(200).json({ success: true, message: 'Batch updated.', data: { batch } });
});

const archive = handle(async (req, res) => {
  const batch = await batchService.archiveBatch(req.access, req.params.batchId, req.body);
  res.status(200).json({ success: true, message: 'Batch archived.', data: { batch } });
});

const enrollStudent = handle(async (req, res) => {
  const batch = await batchService.enrollStudent(req.access, req.params.batchId, req.body);
  res.status(200).json({ success: true, message: 'Student enrolled.', data: { batch } });
});

const removeStudent = handle(async (req, res) => {
  const batch = await batchService.removeStudent(req.access, req.params.batchId, req.params.studentId);
  res.status(200).json({ success: true, message: 'Student removed.', data: { batch } });
});

const assignTutor = handle(async (req, res) => {
  const batch = await batchService.assignTutor(req.access, req.params.batchId, req.body);
  res.status(200).json({ success: true, message: 'Tutor assigned.', data: { batch } });
});

const removeTutor = handle(async (req, res) => {
  const batch = await batchService.removeTutor(req.access, req.params.batchId, req.params.tutorId);
  res.status(200).json({ success: true, message: 'Tutor removed.', data: { batch } });
});

module.exports = { list, get, create, update, archive, enrollStudent, removeStudent, assignTutor, removeTutor };
