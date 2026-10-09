// server/src/controllers/branch.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here.

const branchService = require('../services/branch.service');
const memberService = require('../services/branchMember.service');
const contextService = require('../services/branchContext.service');
const { readActiveBranchHint, setActiveBranchCookie, clearActiveBranchCookie } = require('../utils/activeBranchCookie');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

// ─── context / current branch ───────────────────────────────────────────────────
const context = handle(async (req, res) => {
  const data = await contextService.getBranchContext(req.access, {
    institute: req.institute,
    hint: readActiveBranchHint(req), // untrusted; validated inside the service
  });
  res.status(200).json({ success: true, data });
});

const selectActive = handle(async (req, res) => {
  const branchId = await contextService.selectActiveBranch(req.access, req.body);
  if (branchId) setActiveBranchCookie(res, branchId);
  else clearActiveBranchCookie(res);
  res.status(200).json({ success: true, data: { activeBranchId: branchId } });
});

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

// ─── settings ──────────────────────────────────────────────────────────────────
const getSettings = handle(async (req, res) => {
  const settings = await branchService.getBranchSettings(req.access, req.params.branchId);
  res.status(200).json({ success: true, data: { settings } });
});

const updateSettings = handle(async (req, res) => {
  const settings = await branchService.updateBranchSettings(req.access, req.params.branchId, req.body);
  res.status(200).json({ success: true, message: 'Settings updated.', data: { settings } });
});

// ─── members ───────────────────────────────────────────────────────────────────
const listMembers = handle(async (req, res) => {
  const data = await memberService.getBranchMembers(req.access, req.params.branchId);
  res.status(200).json({ success: true, data });
});

const listCandidates = handle(async (req, res) => {
  const data = await memberService.listMemberCandidates(req.access, req.params.branchId, req.query);
  res.status(200).json({ success: true, data });
});

const addMember = handle(async (req, res) => {
  const { member, created } = await memberService.assignBranchMember(req.access, req.params.branchId, req.body);
  res.status(created ? 201 : 200).json({
    success: true,
    message: created ? 'Member added to branch.' : 'Already a member of this branch.',
    data: { member },
  });
});

const removeMember = handle(async (req, res) => {
  await memberService.removeBranchMember(req.access, req.params.branchId, req.params.userId);
  res.status(200).json({ success: true, message: 'Member removed from branch.' });
});

module.exports = {
  context, selectActive,
  list, get, create, update, activate, suspend, archive,
  getSettings, updateSettings,
  listMembers, listCandidates, addMember, removeMember,
};
