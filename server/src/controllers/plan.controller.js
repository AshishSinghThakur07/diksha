// server/src/controllers/plan.controller.js
// Thin HTTP layer for plan management. Authorization and rules live in services/plan.service.js.

const planService = require('../services/plan.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const catalog = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await planService.getCatalog(req.access) });
});

const list = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await planService.listPlans(req.access, req.query) });
});

const get = handle(async (req, res) => {
  const plan = await planService.getPlan(req.access, req.params.planId);
  res.status(200).json({ success: true, data: { plan } });
});

const create = handle(async (req, res) => {
  const plan = await planService.createPlan(req.access, req.body);
  res.status(201).json({ success: true, message: 'Plan created.', data: { plan } });
});

const update = handle(async (req, res) => {
  const plan = await planService.updatePlan(req.access, req.params.planId, req.body);
  res.status(200).json({ success: true, message: 'Plan updated.', data: { plan } });
});

const setEntitlements = handle(async (req, res) => {
  const plan = await planService.setPlanEntitlements(req.access, req.params.planId, req.body);
  res.status(200).json({ success: true, message: 'Entitlements updated.', data: { plan } });
});

const lifecycle = (action, message) =>
  handle(async (req, res) => {
    const plan = await planService.changePlanStatus(req.access, action, req.params.planId, req.body);
    res.status(200).json({ success: true, message, data: { plan } });
  });

module.exports = {
  catalog,
  list,
  get,
  create,
  update,
  setEntitlements,
  activate: lifecycle('activate', 'Plan activated.'),
  deactivate: lifecycle('deactivate', 'Plan deactivated.'),
  archive: lifecycle('archive', 'Plan archived.'),
};
