// server/src/controllers/subject.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.

const subjectService = require('../services/subject.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await subjectService.listSubjects(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const subject = await subjectService.getSubject(req.access, req.params.subjectId);
  res.status(200).json({ success: true, data: { subject } });
});

const create = handle(async (req, res) => {
  const subject = await subjectService.createSubject(req.access, req.body);
  res.status(201).json({ success: true, message: 'Subject created.', data: { subject } });
});

const update = handle(async (req, res) => {
  const subject = await subjectService.updateSubject(req.access, req.params.subjectId, req.body);
  res.status(200).json({ success: true, message: 'Subject updated.', data: { subject } });
});

const archive = handle(async (req, res) => {
  const subject = await subjectService.archiveSubject(req.access, req.params.subjectId, req.body);
  res.status(200).json({ success: true, message: 'Subject archived.', data: { subject } });
});

const restore = handle(async (req, res) => {
  const subject = await subjectService.restoreSubject(req.access, req.params.subjectId);
  res.status(200).json({ success: true, message: 'Subject restored.', data: { subject } });
});

module.exports = { list, get, create, update, archive, restore };
