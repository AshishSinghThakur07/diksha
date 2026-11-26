// server/src/controllers/parent.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here, and nothing about the institute or role is read from the request.

const parentService = require('../services/parent.service');
const guardianService = require('../services/guardian.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const create = handle(async (req, res) => {
  const parent = await parentService.createParent(req.access, req.body);
  res.status(201).json({ success: true, message: 'Parent created.', data: { parent } });
});

const list = handle(async (req, res) => {
  const data = await parentService.listParents(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const parent = await parentService.getParent(req.access, req.params.parentId);
  res.status(200).json({ success: true, data: { parent } });
});

const update = handle(async (req, res) => {
  const parent = await parentService.updateParent(req.access, req.params.parentId, req.body);
  res.status(200).json({ success: true, message: 'Parent updated.', data: { parent } });
});

const archive = handle(async (req, res) => {
  const parent = await parentService.archiveParent(req.access, req.params.parentId, req.body);
  res.status(200).json({ success: true, message: 'Parent archived.', data: { parent } });
});

const listStudents = handle(async (req, res) => {
  const students = await guardianService.getParentStudents(req.access, req.params.parentId);
  res.status(200).json({ success: true, data: { students } });
});

const linkAccount = handle(async (req, res) => {
  const parent = await parentService.linkParentAccount(req.access, req.params.parentId, req.body);
  res.status(200).json({ success: true, message: 'Parent account linked.', data: { parent } });
});

const unlinkAccount = handle(async (req, res) => {
  const parent = await parentService.unlinkParentAccount(req.access, req.params.parentId, req.body);
  res.status(200).json({ success: true, message: 'Parent account unlinked.', data: { parent } });
});

module.exports = { create, list, get, update, archive, listStudents, linkAccount, unlinkAccount };
