const { before, after, beforeEach, afterEach, test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Payment = src('models/Payment');
const Subscription = src('models/Subscription');
const SubscriptionEvent = src('models/SubscriptionEvent');
const User = src('models/User');
const { addInterval } = src('subscription/time');

const feesAccount = { accountId: 'acc_school', keyId: 'fee-key', keySecret: 'test-fee-key', webhookSecret: 'test-school-hook' };
const saasAccount = { accountId: 'acc_diksha', keyId: 'saas-key', keySecret: 'test-saas-key', webhookSecret: 'test-diksha-hook' };
const billing = '/api/saas-billing';
const paymentHook = '/api/payment-webhooks/razorpay';
const buyer = { stateCode: '27', address: '10 Example Road, Pune, 411001', gstin: '27ABCDE1234F1Z5' };
const realFetch = fetch;
let http;
let world;
let links;
let refunds;
let loseFirstLinkResponse;

before(async () => {
  await db.connect();
  http = await api.start();
  Object.assign(process.env, {
    RAZORPAY_SAAS_ACCOUNT: JSON.stringify(saasAccount), DIKSHA_BILLING_NAME: 'Diksha Test',
    DIKSHA_BILLING_ADDRESS: '9 Test Road, Pune', DIKSHA_BILLING_GSTIN: '27AAAAA1111A1Z5',
    DIKSHA_BILLING_SAC: '998314', DIKSHA_BILLING_GST_BPS: '1800',
  });
});

after(async () => {
  await http.stop();
  await db.disconnect();
});

beforeEach(async () => {
  await db.clear();
  world = await build({ subscriptions: true });
  process.env.RAZORPAY_FEE_ACCOUNTS = JSON.stringify({ [String(world.A._id)]: feesAccount });
  links = new Map();
  refunds = new Map();
  loseFirstLinkResponse = false;
  globalThis.fetch = async (input, options) => {
    if (!String(input).startsWith('https://api.razorpay.com/v1/')) return realFetch(input, options);
    const account = [feesAccount, saasAccount].find(({ keyId, keySecret }) =>
      options.headers.Authorization === `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`);
    assert.ok(account);
    const response = (body) => ({ ok: true, json: async () => body });
    const url = new URL(input);
    if (options.method === 'POST') {
      const order = JSON.parse(options.body);
      assert.equal(order.accept_partial, false);
      const key = `${account.accountId}:${order.reference_id}`;
      if (links.has(key)) return { ok: false };
      const link = { ...order, id: `plink_${order.reference_id}`, short_url: `https://rzp.io/i/${order.reference_id}` };
      links.set(key, link);
      if (loseFirstLinkResponse) { loseFirstLinkResponse = false; throw new Error('Simulated provider timeout'); }
      return response(link);
    }
    if (url.pathname === '/v1/payment_links') {
      const found = links.get(`${account.accountId}:${url.searchParams.get('reference_id')}`);
      return response({ payment_links: found ? [found] : [] });
    }
    const found = refunds.get(`${account.accountId}:${url.pathname}`);
    return found ? response(found) : { ok: false };
  };
});

afterEach(() => { globalThis.fetch = realFetch; });

async function makeFee() {
  const session = await f.createAcademicSession(world.A._id, { status: 'active', isCurrent: true });
  const student = await f.createStudent(world.A._id, world.a1._id, { firstName: 'Student', admissionNumber: 'PAY-01' });
  await User.updateOne({ _id: world.studentA1._id }, { $set: { linkedStudentId: student._id } });
  const parent = await f.createParent(world.A._id, { phone: '9876511122' });
  await f.createGuardianLink(world.A._id, student._id, parent._id, { relationshipType: 'FATHER', isPrimary: true });
  const linked = await http.post(`/api/parents/${parent._id}/account-link`, { as: world.ownerA, body: { userId: String(world.parentA1._id) } });
  assert.equal(linked.status, 200, linked.text);
  const structure = await http.post('/api/fees/structures', { as: world.ownerA, body: {
    academicSessionId: String(session._id), name: 'Quarterly Fee', structureCode: 'TEST-ONLINE',
    components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 30000 }],
    installmentConfig: { enabled: true, installmentsCount: 2, intervalDays: 30 }, status: 'active',
  } });
  assert.equal(structure.status, 201, structure.text);
  const result = await http.post('/api/fees/assignments', { as: world.ownerA, body: { feeStructureId: structure.body.data._id, studentId: String(student._id) } });
  assert.equal(result.status, 201, result.text);
  return { student, feeId: result.body.data._id };
}

function capture(kind, checkout, account, paymentReference, overrides = {}, secret = account.webhookSecret) {
  const link = links.get(`${account.accountId}:${checkout.id}`);
  const body = JSON.stringify({
    account_id: account.accountId, event: 'payment_link.paid', created_at: Math.floor(Date.now() / 1000),
    payload: {
      payment_link: { entity: { ...link, amount_paid: link.amount, status: 'paid' } },
      payment: { entity: { id: paymentReference, amount: link.amount, currency: link.currency, status: 'captured', method: 'upi', ...overrides } },
    },
  });
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  const route = kind === 'fees' ? `fees/${world.A._id}` : 'saas';
  return http.post(`${paymentHook}/${route}`, { rawBody: body, headers: { 'x-razorpay-signature': signature } });
}

test('Module 38 scopes checkout to payer, resumes a lost response and applies a signed capture once', async () => {
  const { student, feeId } = await makeFee();
  const url = `/api/fee-checkouts/${feeId}/checkout`;
  assert.equal((await http.post(url, { as: world.ownerA, body: {} })).status, 403);
  assert.equal((await http.post(url, { as: world.parentA1, body: { studentId: String(world.B._id) } })).status, 404);
  assert.equal((await http.post(url, { as: world.studentA1, body: { amountMinor: 1 } })).status, 400);

  loseFirstLinkResponse = true;
  const opened = await http.post(url, { as: world.parentA1, body: { studentId: String(student._id) } });
  assert.equal(opened.status, 200, opened.text);
  const checkout = opened.body.data;
  assert.equal(checkout.amountMinor, 30000);
  assert.equal((await http.post(url, { as: world.studentA1, body: {} })).body.data.id, checkout.id);
  assert.equal((await capture('fees', checkout, feesAccount, 'pay_good', {}, saasAccount.webhookSecret)).status, 403);
  assert.equal((await capture('saas', checkout, feesAccount, 'pay_good', {}, saasAccount.webhookSecret)).status, 403);
  assert.equal(await Payment.countDocuments({}).byTenant(world.A._id), 0);
  const results = await Promise.all([capture('fees', checkout, feesAccount, 'pay_good'), capture('fees', checkout, feesAccount, 'pay_good')]);
  for (const result of results) assert.equal(result.status, 204, result.text);
  const portal = await http.get('/api/fees/me', { as: world.studentA1 });
  assert.equal(portal.body.data.totals.outstandingAmountMinor, 0);
  assert.equal(portal.body.data.recentPayments.length, 1);
  assert.match(portal.body.data.recentPayments[0].receiptNumber, /^RCP-\d{6}-000001$/);
  assert.equal(portal.body.data.recentPayments[0].internalNotes, undefined);
  assert.equal(await SubscriptionEvent.countDocuments({ type: 'SUBSCRIPTION_RENEWED' }).byTenant(world.A._id), 0);
});

test('Module 38 sends stale captures to the institute owner and verifies the external refund before resolution', async () => {
  const { student, feeId } = await makeFee();
  const opened = await http.post(`/api/fee-checkouts/${feeId}/checkout`, { as: world.studentA1, body: {} });
  assert.equal(opened.status, 200, opened.text);
  const checkout = opened.body.data;
  const pay = await http.post('/api/payments', { as: world.ownerA, body: {
    studentId: String(student._id), studentFeeId: feeId, amountMinor: 10000, paymentMethod: 'cash',
  } });
  assert.equal(pay.status, 201, pay.text);
  const event = await capture('fees', checkout, feesAccount, 'pay_stale');
  assert.equal(event.status, 204, event.text);
  assert.equal(await Payment.countDocuments({}).byTenant(world.A._id), 1);
  const review = '/api/fee-checkouts/review';
  assert.equal((await http.get(review, { as: world.superAdmin, headers: { 'X-Institute-Id': String(world.A._id) } })).status, 403);
  assert.deepEqual((await http.get(review, { as: world.ownerB })).body.data, []);
  const pending = await http.get(review, { as: world.ownerA });
  assert.equal(pending.body.data[0].reason, 'OVERPAYMENT_NOT_ALLOWED');
  const refundPath = `/v1/payments/pay_stale/refunds/rfnd_review`;
  const reference = { id: 'rfnd_review', payment_id: 'pay_stale', currency: 'INR', amount: 30000 };
  const resolve = () => http.post(`${review}/${checkout.id}/pay_stale/refund`, { as: world.ownerA, body: { refundReference: reference.id } });
  refunds.set(`${feesAccount.accountId}:${refundPath}`, { ...reference, status: 'pending' });
  assert.equal((await resolve()).status, 409);
  refunds.set(`${feesAccount.accountId}:${refundPath}`, { ...reference, status: 'processed' });
  assert.equal((await resolve()).status, 204);
  assert.deepEqual((await http.get(review, { as: world.ownerA })).body.data, []);
});

test('Modules 39–40 quote GST, isolate invoices and renew the period exactly once after capture', async () => {
  const sub = await Subscription.findOne({}).byTenant(world.A._id).lean();
  const request = () => http.post(`${billing}/invoices`, { as: world.ownerA, body: buyer });
  const first = await request();
  assert.equal(first.status, 200, first.text);
  const invoice = first.body.data;
  assert.equal(invoice.taxes.cgstMinor, Math.round(world.basePlan.priceMinor * 0.09));
  assert.equal(invoice.taxes.sgstMinor, invoice.taxes.cgstMinor);
  assert.equal(invoice.taxes.igstMinor, 0);
  assert.equal((await request()).body.data.id, invoice.id);
  const path = `${billing}/invoices/${invoice.id}`;
  assert.equal((await http.get(path, { as: world.ownerB, headers: { 'X-Institute-Id': String(world.A._id) } })).status, 404);
  assert.equal((await http.get(path, { as: world.studentA1 })).status, 403);
  assert.equal((await http.get(`${path}/pdf`, { as: world.ownerA })).status, 409);
  const opened = await http.post(`${path}/checkout`, { as: world.ownerA, body: {} });
  assert.equal(opened.status, 200, opened.text);
  const checkout = opened.body.data;
  assert.equal(checkout.amountMinor, invoice.totalMinor);
  assert.equal((await Subscription.findById(sub._id).byTenant(world.A._id).lean()).currentPeriodEnd.getTime(), sub.currentPeriodEnd.getTime());

  for (let i = 0; i < 2; i += 1) {
    const event = await capture('saas', checkout, saasAccount, 'pay_invoice');
    assert.equal(event.status, 204, event.text);
  }
  const renewed = await Subscription.findById(sub._id).byTenant(world.A._id).lean();
  assert.equal(renewed.currentPeriodEnd.getTime(), addInterval(sub.currentPeriodEnd, world.basePlan.billingInterval).getTime());
  assert.equal(await SubscriptionEvent.countDocuments({ type: 'SUBSCRIPTION_RENEWED' }).byTenant(world.A._id), 1);
  assert.equal(await Payment.countDocuments({}).byTenant(world.A._id), 0);
  const paid = await http.get(path, { as: world.ownerA });
  assert.equal(paid.body.data.status, 'paid');
  assert.match(paid.body.data.number, /^DK\/\d{4}\/\d{7}$/);
  const pdf = await http.get(`${path}/pdf`, { as: world.ownerA });
  assert.equal(pdf.status, 200, pdf.text);
  assert.match(pdf.headers.get('content-type'), /^application\/pdf/);
  assert.match(pdf.text, /^%PDF-/);
});

test('Module 40 does not renew an invoice if a platform transition moved the quoted subscription period', async () => {
  const opened = await http.post(`${billing}/invoices`, { as: world.ownerA, body: { ...buyer, stateCode: '29', gstin: '' } });
  assert.equal(opened.status, 200, opened.text);
  const invoice = opened.body.data;
  assert.equal(invoice.taxes.cgstMinor, 0);
  assert.equal(invoice.taxes.igstMinor, Math.round(world.basePlan.priceMinor * 0.18));
  const session = await http.post(`${billing}/invoices/${invoice.id}/checkout`, { as: world.ownerA, body: {} });
  assert.equal(session.status, 200, session.text);
  const adminContext = { as: world.superAdmin, headers: { 'X-Institute-Id': String(world.A._id) } };
  const manual = await http.post('/api/subscription/renew', { ...adminContext, body: {} });
  assert.equal(manual.status, 200, manual.text);
  const event = await capture('saas', session.body.data, saasAccount, 'pay_oldperiod');
  assert.equal(event.status, 204, event.text);
  assert.equal(await SubscriptionEvent.countDocuments({ type: 'SUBSCRIPTION_RENEWED' }).byTenant(world.A._id), 1);
  assert.equal((await http.get(`${billing}/review`, { as: world.ownerA })).status, 403);
  assert.equal((await http.get(`${billing}/review`, adminContext)).body.data[0].reason, 'STALE_INVOICE');
});
