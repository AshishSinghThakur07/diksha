// server/src/controllers/user.controller.js
// Thin HTTP layer: forwards AccessContext + raw input to user.service and shapes responses.

const userService = require('../services/user.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await userService.listInstituteUsers(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const user = await userService.getInstituteUser(req.access, req.params.userId);
  res.status(200).json({ success: true, data: { user } });
});

const create = handle(async (req, res) => {
  const user = await userService.provisionInstituteUser(req.access, req.body);
  res.status(201).json({ success: true, message: 'User created.', data: { user } });
});

const update = handle(async (req, res) => {
  const user = await userService.updateInstituteUser(req.access, req.params.userId, req.body);
  res.status(200).json({ success: true, message: 'User updated.', data: { user } });
});

const changeStatus = handle(async (req, res) => {
  const user = await userService.updateInstituteUserStatus(req.access, req.params.userId, req.body);
  res.status(200).json({ success: true, message: 'User status updated.', data: { user } });
});

const linkStudent = handle(async (req, res) => {
  const user = await userService.linkUserToStudent(req.access, req.params.userId, req.body);
  res.status(200).json({ success: true, message: 'Student profile linked to user account.', data: { user } });
});

const unlinkStudent = handle(async (req, res) => {
  const user = await userService.unlinkUserFromStudent(req.access, req.params.userId, req.body);
  res.status(200).json({ success: true, message: 'Student profile unlinked from user account.', data: { user } });
});

module.exports = { list, get, create, update, changeStatus, linkStudent, unlinkStudent };
