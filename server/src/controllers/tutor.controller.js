// server/src/controllers/tutor.controller.js
// Thin HTTP layer: pass the AccessContext + raw input to the service, shape the response.
// No authorization or business rules live here, and nothing about the institute, role or branch is read from the request.

const tutorService = require('../services/tutor.service');

// Express 4 does not forward async rejections — wrap every handler.
const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const list = handle(async (req, res) => {
  const data = await tutorService.listTutors(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const get = handle(async (req, res) => {
  const tutor = await tutorService.getTutor(req.access, req.params.tutorId);
  res.status(200).json({ success: true, data: { tutor } });
});

const create = handle(async (req, res) => {
  const tutor = await tutorService.createTutor(req.access, req.body);
  res.status(201).json({ success: true, message: 'Tutor created.', data: { tutor } });
});

const update = handle(async (req, res) => {
  const tutor = await tutorService.updateTutor(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Tutor updated.', data: { tutor } });
});

const updateExpertise = handle(async (req, res) => {
  const tutor = await tutorService.updateTutorExpertise(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Expertise updated.', data: { tutor } });
});

const changeStatus = handle(async (req, res) => {
  const tutor = await tutorService.updateTutorStatus(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Tutor status updated.', data: { tutor } });
});

const archive = handle(async (req, res) => {
  const tutor = await tutorService.archiveTutor(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Tutor archived.', data: { tutor } });
});

const getBranches = handle(async (req, res) => {
  const data = await tutorService.getTutorBranches(req.access, req.params.tutorId);
  res.status(200).json({ success: true, data });
});

const assignBranch = handle(async (req, res) => {
  const data = await tutorService.assignTutorToBranch(req.access, req.params.tutorId, req.body);
  res.status(201).json({ success: true, message: 'Branch assigned.', data });
});

const removeBranch = handle(async (req, res) => {
  const data = await tutorService.removeTutorFromBranch(req.access, req.params.tutorId, req.params.branchId);
  res.status(200).json({ success: true, message: 'Branch removed.', data });
});

const linkAccount = handle(async (req, res) => {
  const tutor = await tutorService.linkTutorAccount(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Tutor account linked.', data: { tutor } });
});

const unlinkAccount = handle(async (req, res) => {
  const tutor = await tutorService.unlinkTutorAccount(req.access, req.params.tutorId, req.body);
  res.status(200).json({ success: true, message: 'Tutor account unlinked.', data: { tutor } });
});

module.exports = {
  list, get, create, update, updateExpertise, changeStatus, archive, getBranches, assignBranch, removeBranch,
  linkAccount, unlinkAccount,
};
