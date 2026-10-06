// server/src/controllers/branch.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here.

const branchService = require('../services/branch.service');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await branchService.listBranches(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const branch = await branchService.getBranch(req.access, req.params.branchId);
  res.status(200).json({ success: true, data: { branch } });
});

const create = handle(async (req, res) => {
  const branch = await branchService.createBranch(req.access, req.body);
  res.status(201).json({ success: true, message: 'Branch created.', data: { branch } });
});

const update = handle(async (req, res) => {
  const branch = await branchService.updateBranch(req.access, req.params.branchId, req.body);
  res.status(200).json({ success: true, message: 'Branch updated.', data: { branch } });
});

const lifecycle = (action, message) =>
  handle(async (req, res) => {
    const branch = await branchService.changeBranchStatus(req.access, action, req.params.branchId, req.body);
    res.status(200).json({ success: true, message, data: { branch } });
  });

const activate = lifecycle('activate', 'Branch activated.');
const suspend  = lifecycle('suspend', 'Branch suspended.');
const archive  = lifecycle('archive', 'Branch archived.');

module.exports = { list, get, create, update, activate, suspend, archive };
