const mongoose = require('mongoose');
const { ROLES } = require('../../authorization/roles');
const AppError = require('../../utils/AppError');
const fee = require('./feeCheckout.service');
const saas = require('../billing/saasBilling.service');
const gateway = require('./razorpay.service');

const TARGET = { fees: 'student_fee_id', saas: 'invoice_id' };
const LINK_LIFETIME_MS = 30 * 60 * 1000;

function withTarget(kind, instituteId, targetId, work) {
  return mongoose.connection.runTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `${mongoose.connection.schema}.gateway:${kind}:${instituteId}:${targetId}`,
    ]);
    return work(client);
  });
}

async function reserve(kind, access, targetId, studentId) {
  const instituteId = String(access.instituteId);
  return withTarget(kind, instituteId, targetId, async (client) => {
    if (kind === 'saas') saas.assertBillingAccess(access);
    const quote = kind === 'fees'
      ? await fee.checkoutQuote(access, targetId, studentId)
      : await saas.checkoutQuote(client, instituteId, targetId);
    const merchant = gateway.merchantFor(kind, instituteId);
    if (!merchant) throw gateway.unavailable();

    const column = TARGET[kind];
    const values = [instituteId, targetId];
    const { rowCount } = await client.query(`SELECT 1 FROM gateway_captures c JOIN gateway_checkouts g ON g.id = c.checkout_id
      WHERE g.institute_id = $1 AND g.${column} = $2 AND c.status = 'needs_review' LIMIT 1`, values);
    if (rowCount) throw AppError.conflict('A previous payment is under review. Contact billing support before trying again.');

    await client.query(`UPDATE gateway_checkouts SET status = 'expired' WHERE institute_id = $1 AND ${column} = $2
      AND status IN ('creating', 'open') AND expires_at <= now()`, values);
    const { rows: [existing] } = await client.query(`SELECT * FROM gateway_checkouts WHERE institute_id = $1 AND ${column} = $2
      AND status IN ('creating', 'open')`, values);
    if (existing) {
      if (existing.merchant_id !== merchant.accountId || Number(existing.amount_minor) !== quote.amountMinor || existing.currency !== quote.currency) {
        throw AppError.conflict('The checkout details changed. Wait for the existing link to expire before trying again.');
      }
      return { checkout: existing, merchant, description: quote.description };
    }

    const { rows: [checkout] } = await client.query(`INSERT INTO gateway_checkouts
      (institute_id, ${column}, created_by, merchant_id, amount_minor, currency, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
    [...values, String(access.userId), merchant.accountId, quote.amountMinor, quote.currency, new Date(Date.now() + LINK_LIFETIME_MS)]);
    return { checkout, merchant, description: quote.description };
  });
}

async function beginCheckout(kind, access, targetId, studentId) {
  const { checkout, merchant, description } = await reserve(kind, access, targetId, studentId);
  const view = (row) => ({ id: row.id, url: row.checkout_url, expiresAt: row.expires_at, amountMinor: Number(row.amount_minor), currency: row.currency });
  if (checkout.checkout_url) return view(checkout);

  const link = await gateway.getOrCreateLink(merchant, checkout, description);
  return withTarget(kind, checkout.institute_id, targetId, async (client) => {
    const { rows: [row] } = await client.query(`UPDATE gateway_checkouts SET provider_link_id = $2, checkout_url = $3,
      status = 'open' WHERE id = $1 AND status IN ('creating', 'open') AND (provider_link_id IS NULL OR provider_link_id = $2)
      RETURNING *`, [checkout.id, link.id, link.url]);
    if (!row) throw AppError.conflict('The checkout changed while opening. Refresh to see the current payment status.');
    return view(row);
  });
}

function matchesQuote(checkout, link, payment) {
  const amount = Number(checkout.amount_minor);
  return payment.amount === amount && link.amount === amount && link.amount_paid === amount &&
    payment.currency === checkout.currency && link.currency === checkout.currency;
}

async function applyCapture(client, kind, checkout, event) {
  const { link, payment, capturedAt } = event;
  if (checkout.status === 'settled' || checkout.status === 'needs_review') return { reason: 'ADDITIONAL_CAPTURE' };
  if (!matchesQuote(checkout, link, payment)) return { reason: 'QUOTE_MISMATCH' };

  await client.query('SAVEPOINT apply_gateway_capture');
  try {
    const paymentId = kind === 'fees' ? await fee.settleFee(checkout, payment, capturedAt) : null;
    if (kind === 'saas') await saas.settleInvoice(client, checkout, capturedAt);
    await client.query('RELEASE SAVEPOINT apply_gateway_capture');
    return { paymentId };
  } catch (error) {
    if (!(error instanceof AppError) || ![404, 409].includes(error.statusCode)) throw error;
    await client.query('ROLLBACK TO SAVEPOINT apply_gateway_capture');
    await client.query('RELEASE SAVEPOINT apply_gateway_capture');
    return { reason: error.errorCode || 'TARGET_CHANGED' };
  }
}

async function acceptWebhook(kind, instituteId, body, signature) {
  const merchant = gateway.merchantFor(kind, instituteId);
  const event = gateway.readWebhook(merchant, body, signature);
  if (!event) return;

  const column = TARGET[kind];
  const values = [event.link.reference_id, merchant.accountId];
  const query = `SELECT * FROM gateway_checkouts WHERE id = $1 AND merchant_id = $2 AND ${column} IS NOT NULL`;
  if (kind === 'fees') values.push(instituteId);
  const scopedQuery = kind === 'fees' ? `${query} AND institute_id = $3` : query;
  const { rows: [initial] } = await mongoose.connection.pool.query(scopedQuery, values);
  if (!initial) return; // The account may also host links for other applications.

  await withTarget(kind, initial.institute_id, initial[column], async (client) => {
    const { rows: [checkout] } = await client.query(scopedQuery, values);
    const { link, payment, capturedAt } = event;
    if (checkout.provider_link_id && checkout.provider_link_id !== link.id) {
      throw AppError.badRequest('The Razorpay link does not match the checkout.');
    }

    // Reserve the provider payment ID before touching either ledger. A replay of this ID is a no-op.
    const { rowCount } = await client.query(`INSERT INTO gateway_captures
      (institute_id, merchant_id, provider_payment_id, checkout_id, amount_minor, currency, captured_at, status)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'needs_review') ON CONFLICT DO NOTHING`,
    [checkout.institute_id, merchant.accountId, payment.id, checkout.id, payment.amount, payment.currency, capturedAt]);
    if (!rowCount) return;

    const { paymentId = null, reason = null } = await applyCapture(client, kind, checkout, event);
    const status = reason ? 'needs_review' : 'settled';
    await client.query(`UPDATE gateway_captures SET status = $3, review_reason = $4, payment_id = $5
      WHERE merchant_id = $1 AND provider_payment_id = $2`, [merchant.accountId, payment.id, status, reason, paymentId]);
    await client.query(`UPDATE gateway_checkouts SET status = CASE WHEN status = 'settled' THEN status ELSE $2 END,
      provider_link_id = COALESCE(provider_link_id, $3) WHERE id = $1`, [checkout.id, status, link.id]);
  });
}

function assertReviewAccess(kind, access) {
  if (kind === 'saas') saas.assertBillingAccess(access, true);
  else if (!access.instituteId || access.role !== ROLES.INSTITUTE_ADMIN) throw AppError.forbidden();
}

const captureView = (row) => ({
  paymentReference: row.provider_payment_id, checkoutId: row.checkout_id, feeId: row.student_fee_id, invoiceId: row.invoice_id,
  amountMinor: Number(row.amount_minor), currency: row.currency, capturedAt: row.captured_at, reason: row.review_reason,
});

async function listReview(kind, access) {
  assertReviewAccess(kind, access);
  const { rows } = await mongoose.connection.pool.query(`SELECT c.*, g.student_fee_id, g.invoice_id
    FROM gateway_captures c JOIN gateway_checkouts g ON g.id = c.checkout_id
    WHERE g.institute_id = $1 AND g.${TARGET[kind]} IS NOT NULL AND c.status = 'needs_review'
    ORDER BY c.captured_at DESC, c.provider_payment_id DESC LIMIT 100`, [String(access.instituteId)]);
  return rows.map(captureView);
}

async function recordRefund(kind, access, checkoutId, paymentReference, refundReference) {
  assertReviewAccess(kind, access);
  const instituteId = String(access.instituteId);
  const column = TARGET[kind];
  const { rows: [capture] } = await mongoose.connection.pool.query(`SELECT c.*, g.${column}
    FROM gateway_captures c JOIN gateway_checkouts g ON g.id = c.checkout_id
    WHERE g.institute_id = $1 AND c.checkout_id = $2 AND c.provider_payment_id = $3
      AND g.${column} IS NOT NULL AND c.status = 'needs_review'`, [instituteId, checkoutId, paymentReference]);
  if (!capture) throw AppError.notFound('Capture awaiting review not found.');
  const merchant = gateway.merchantFor(kind, instituteId);
  if (merchant?.accountId !== capture.merchant_id) throw gateway.unavailable();
  await gateway.verifyFullRefund(merchant, capture, refundReference);

  await withTarget(kind, instituteId, capture[column], async (client) => {
    await client.query(`UPDATE gateway_captures SET status = 'refunded', refund_reference = $3, resolved_by = $4, resolved_at = now()
      WHERE merchant_id = $1 AND provider_payment_id = $2 AND status = 'needs_review'`,
    [capture.merchant_id, paymentReference, refundReference, String(access.userId)]);
    await client.query(`UPDATE gateway_checkouts SET status = 'expired' WHERE id = $1 AND status = 'needs_review'
      AND NOT EXISTS (SELECT 1 FROM gateway_captures WHERE checkout_id = $1 AND status = 'needs_review')`, [checkoutId]);
  });
}

module.exports = { beginCheckout, acceptWebhook, listReview, recordRefund,
  voidInvoice: (access, id) => withTarget('saas', String(access.instituteId), id, (client) => saas.voidInvoice(client, access, id)),
};
