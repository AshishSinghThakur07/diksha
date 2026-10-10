// server/src/controllers/subscription.controller.js
// Thin HTTP layer. All authorization and lifecycle rules live in services/subscription.service.js.

const subscriptionService = require('../services/subscription.service');
const planChangeService = require('../services/subscriptionPlanChange.service');
const eventsService = require('../services/subscriptionEvents.service');
const entitlementView = require('../services/entitlementView.service');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const get = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await subscriptionService.getCurrentSubscription(req.access) });
});

const action = (name, message) =>
  handle(async (req, res) => {
    const data = await subscriptionService[name](req.access, req.body);
    res.status(200).json({ success: true, message, data });
  });

const listAll = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await subscriptionService.listSubscriptions(req.access, req.query) });
});

const listUnsubscribed = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await subscriptionService.listUnsubscribedInstitutes(req.access, req.query) });
});

const events = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await eventsService.getSubscriptionEvents(req.access, req.query) });
});

const entitlements = handle(async (req, res) => {
  res.status(200).json({ success: true, data: await entitlementView.getEntitlementsView(req.access) });
});

module.exports = {
  get,
  listAll,
  listUnsubscribed,
  events,
  entitlements,
  requestPlanChange: handle(async (req, res) => {
    const data = await planChangeService.requestPlanChange(req.access, req.body);
    res.status(201).json({ success: true, message: 'Your request was recorded. A platform administrator will review it.', data });
  }),
  changePlan: handle(async (req, res) => {
    const data = await planChangeService.applyPlanChange(req.access, req.body);
    res.status(200).json({ success: true, message: 'Plan changed.', data });
  }),
  trial: handle(async (req, res) => {
    const data = await subscriptionService.startTrial(req.access, req.body);
    res.status(201).json({ success: true, message: 'Trial started.', data });
  }),
  assign: handle(async (req, res) => {
    const data = await subscriptionService.assignSubscription(req.access, req.body);
    res.status(201).json({ success: true, message: 'Subscription created.', data });
  }),
  activate: action('activateSubscription', 'Subscription activated.'),
  pause: action('pauseSubscription', 'Subscription paused.'),
  pastDue: action('markPastDue', 'Subscription marked past due.'),
  renew: action('renewSubscription', 'Subscription renewed.'),
  expire: action('expireSubscription', 'Subscription expired.'),
  cancel: action('cancelSubscription', 'Cancellation recorded.'),
  revokeCancellation: action('revokeCancellation', 'Cancellation revoked.'),
};
