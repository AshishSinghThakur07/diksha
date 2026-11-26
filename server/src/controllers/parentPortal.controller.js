// server/src/controllers/parentPortal.controller.js
// Thin HTTP layer for the self-service Parent Portal (/api/parents/me).

const parentPortalService = require('../services/parentPortal.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const getMe = handle(async (req, res) => {
  const data = await parentPortalService.getMyPortalProfile(req.access);
  res.status(200).json({ success: true, data });
});

const updateMe = handle(async (req, res) => {
  const data = await parentPortalService.updateMyPortalProfile(req.access, req.body);
  res.status(200).json({ success: true, message: 'Profile updated.', data });
});

const listChildren = handle(async (req, res) => {
  const data = await parentPortalService.getMyChildren(req.access);
  res.status(200).json({ success: true, data });
});

const getChildDetails = handle(async (req, res) => {
  const data = await parentPortalService.getMyChildDetails(req.access, req.params.studentId);
  res.status(200).json({ success: true, data });
});

module.exports = { getMe, updateMe, listChildren, getChildDetails };
