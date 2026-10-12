// server/src/controllers/guardian.controller.js
// Thin HTTP layer for the student–guardian relationship (mounted under /api/students/:studentId/guardians, see
// server/src/routes/guardian.routes.js). No authorization or business rules live here.

const guardianService = require('../services/guardian.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const guardians = await guardianService.getStudentGuardians(req.access, req.params.studentId);
  res.status(200).json({ success: true, data: { guardians } });
});

const link = handle(async (req, res) => {
  const relationship = await guardianService.linkParentToStudent(req.access, req.params.studentId, req.body);
  res.status(201).json({ success: true, message: 'Guardian linked.', data: { relationship } });
});

const update = handle(async (req, res) => {
  const relationship = await guardianService.updateGuardianRelationship(req.access, req.params.studentId, req.params.relationshipId, req.body);
  res.status(200).json({ success: true, message: 'Relationship updated.', data: { relationship } });
});

const unlink = handle(async (req, res) => {
  const relationship = await guardianService.unlinkParentFromStudent(req.access, req.params.studentId, req.params.relationshipId, req.body);
  res.status(200).json({ success: true, message: 'Guardian unlinked.', data: { relationship } });
});

module.exports = { list, link, update, unlink };
