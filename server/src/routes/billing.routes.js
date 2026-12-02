const express = require('express');
const { z } = require('zod');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const AppError = require('../utils/AppError');
const { parse } = require('../validators/fee.validator');
const invoices = require('../services/billing/saasBilling.service');
const checkouts = require('../services/payments/gatewayCheckout.service');
const { merchantFor } = require('../services/payments/razorpay.service');
const { writeInvoice } = require('../services/billing/invoicePdf');

const objectId = z.string().regex(/^[a-f0-9]{24}$/i).transform((value) => value.toLowerCase());
const empty = z.object({}).strict();
const feeCheckoutBody = z.object({ studentId: objectId.optional() }).strict();
const buyerBody = z.object({
  stateCode: z.string().regex(/^(0[1-9]|[12][0-9]|3[0-8])$/),
  gstin: z.string().trim().toUpperCase().max(15).optional(),
  address: z.string().trim().min(5).max(500),
}).strict();
const refundBody = z.object({ refundReference: z.string().regex(/^rfnd_[a-zA-Z0-9]{1,60}$/) }).strict();
const providerPaymentId = z.string().regex(/^pay_[a-zA-Z0-9]{1,60}$/);

const route = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res)).catch(next);
const ok = (res, data) => res.json({ success: true, data });
const feeRouter = express.Router();
const saasRouter = express.Router();

feeRouter.use(noStore, protect, resolveAccess);
feeRouter.post('/:id/checkout', requirePermission(PERMISSIONS.FEE_READ_OWN), route(async (req, res) => {
  const { studentId } = parse(feeCheckoutBody, req.body || {});
  ok(res, await checkouts.beginCheckout('fees', req.access, parse(objectId, req.params.id), studentId));
}));

function reviewRoutes(router, kind, permission) {
  router.get('/review', requirePermission(permission), route(async (req, res) => ok(res, await checkouts.listReview(kind, req.access))));
  router.post('/review/:id/:paymentReference/refund', requirePermission(permission), route(async (req, res) => {
    const { refundReference } = parse(refundBody, req.body || {});
    await checkouts.recordRefund(kind, req.access, parse(objectId, req.params.id), parse(providerPaymentId, req.params.paymentReference), refundReference);
    res.sendStatus(204);
  }));
}

reviewRoutes(feeRouter, 'fees', PERMISSIONS.PAYMENT_REFUND_APPROVE);

saasRouter.use(noStore, protect, resolveAccess, requirePermission(PERMISSIONS.SUBSCRIPTION_READ));
saasRouter.get('/invoices', route(async (req, res) => ok(res, {
  invoices: await invoices.listInvoices(req.access),
  canIssue: invoices.canIssueInvoices(), checkoutAvailable: Boolean(merchantFor('saas')),
})));
saasRouter.post('/invoices', route(async (req, res) => ok(res, await invoices.issueInvoice(req.access, req.institute, parse(buyerBody, req.body || {})))));
saasRouter.get('/invoices/:id', route(async (req, res) => ok(res, await invoices.getInvoice(req.access, parse(objectId, req.params.id)))));
saasRouter.post('/invoices/:id/checkout', route(async (req, res) => {
  parse(empty, req.body || {});
  ok(res, await checkouts.beginCheckout('saas', req.access, parse(objectId, req.params.id)));
}));
saasRouter.post('/invoices/:id/void', requirePermission(PERMISSIONS.SUBSCRIPTION_MANAGE), route(async (req, res) => {
  parse(empty, req.body || {});
  ok(res, await checkouts.voidInvoice(req.access, parse(objectId, req.params.id)));
}));
saasRouter.get('/invoices/:id/pdf', route(async (req, res) => {
  const invoice = await invoices.getInvoice(req.access, parse(objectId, req.params.id));
  if (invoice.status !== 'paid') throw AppError.conflict('The tax invoice is available after payment.');
  res.type('application/pdf').attachment(`${invoice.number.replaceAll('/', '-')}.pdf`);
  writeInvoice(invoice, res);
}));
reviewRoutes(saasRouter, 'saas', PERMISSIONS.SUBSCRIPTION_MANAGE);

const webhookRouter = express.Router();
webhookRouter.use(noStore, express.raw({ type: 'application/json', limit: '128kb', inflate: false }));
webhookRouter.post('/fees/:instituteId', route(async (req, res) => {
  const instituteId = parse(objectId, req.params.instituteId);
  await checkouts.acceptWebhook('fees', instituteId, req.body, req.get('x-razorpay-signature'));
  res.sendStatus(204);
}));
webhookRouter.post('/saas', route(async (req, res) => {
  await checkouts.acceptWebhook('saas', null, req.body, req.get('x-razorpay-signature'));
  res.sendStatus(204);
}));

module.exports = { feeRouter, saasRouter, webhookRouter };
