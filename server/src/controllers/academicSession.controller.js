// server/src/controllers/academicSession.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here, and nothing about the institute, role or branch is read
// from the request.

const sessionService = require('../services/academicSession.service');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await sessionService.listSessions(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const session = await sessionService.getSession(req.access, req.params.sessionId);
  res.status(200).json({ success: true, data: { session } });
});

const create = handle(async (req, res) => {
  const session = await sessionService.createSession(req.access, req.body);
  res.status(201).json({ success: true, message: 'Academic session created.', data: { session } });
});

const update = handle(async (req, res) => {
  const session = await sessionService.updateSession(req.access, req.params.sessionId, req.body);
  res.status(200).json({ success: true, message: 'Academic session updated.', data: { session } });
});

const changeStatus = handle(async (req, res) => {
  const session = await sessionService.changeSessionStatus(req.access, req.params.sessionId, req.body);
  res.status(200).json({ success: true, message: 'Session status updated.', data: { session } });
});

const setCurrent = handle(async (req, res) => {
  const session = await sessionService.switchCurrentSession(req.access, req.params.sessionId);
  res.status(200).json({ success: true, message: 'Current session updated.', data: { session } });
});

const archive = handle(async (req, res) => {
  const session = await sessionService.archiveSession(req.access, req.params.sessionId, req.body);
  res.status(200).json({ success: true, message: 'Academic session archived.', data: { session } });
});

module.exports = { list, get, create, update, changeStatus, setCurrent, archive };
