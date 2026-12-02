const { createHmac, timingSafeEqual } = require('node:crypto');
const AppError = require('../../utils/AppError');

const providerId = (prefix) => new RegExp(`^${prefix}_[a-zA-Z0-9]{1,60}$`);
const accountId = providerId('acc');
const linkId = providerId('plink');
const paymentId = providerId('pay');
const refundId = providerId('rfnd');

const unavailable = () => new AppError(503, 'Online checkout is not configured.', { code: 'CHECKOUT_UNAVAILABLE' });
const providerFailure = () => new AppError(502, 'Razorpay could not complete the request. Please try again.', { code: 'GATEWAY_ERROR' });

function readAccounts(value) {
  try {
    const result = JSON.parse(value || '{}');
    return result && typeof result === 'object' && !Array.isArray(result) ? result : {};
  } catch {
    return {};
  }
}

function merchantFor(kind, instituteId) {
  const feeAccounts = readAccounts(process.env.RAZORPAY_FEE_ACCOUNTS);
  const saasAccount = readAccounts(process.env.RAZORPAY_SAAS_ACCOUNT);
  const merchant = kind === 'fees' && Object.hasOwn(feeAccounts, instituteId) ? feeAccounts[instituteId] : kind === 'saas' ? saasAccount : null;
  if (!merchant || !accountId.test(merchant.accountId || '') ||
      !['keyId', 'keySecret', 'webhookSecret'].every((key) => typeof merchant[key] === 'string' && merchant[key].trim())) return null;
  const otherAccounts = Object.entries(feeAccounts).filter(([id]) => kind !== 'fees' || id !== instituteId).map(([, value]) => value);
  if (kind === 'fees') otherAccounts.push(saasAccount);
  if (otherAccounts.some((other) => other?.accountId === merchant.accountId || other?.keyId === merchant.keyId ||
      other?.webhookSecret === merchant.webhookSecret)) return null;
  return merchant;
}

async function request(merchant, path, body) {
  const auth = Buffer.from(`${merchant.keyId}:${merchant.keySecret}`).toString('base64');
  try {
    const response = await fetch(`https://api.razorpay.com/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: globalThis.AbortSignal.timeout(6000),
    });
    if (!response.ok) throw providerFailure();
    return await response.json();
  } catch {
    throw providerFailure();
  }
}

function checkoutDetails(link, checkout) {
  let url;
  try { url = new URL(link.short_url); } catch { throw providerFailure(); }
  if (!linkId.test(link.id || '') || link.reference_id !== checkout.id || link.amount !== Number(checkout.amount_minor) ||
      link.currency !== checkout.currency || url.origin !== 'https://rzp.io' || url.username || url.password) {
    throw providerFailure();
  }
  return { id: link.id, url: url.href };
}

async function getOrCreateLink(merchant, checkout, description) {
  let link;
  try {
    link = await request(merchant, 'payment_links', {
      amount: Number(checkout.amount_minor),
      currency: checkout.currency,
      reference_id: checkout.id,
      description,
      accept_partial: false,
      expire_by: Math.floor(checkout.expires_at.valueOf() / 1000),
      notify: { sms: false, email: false },
      reminder_enable: false,
    });
  } catch {
    // Razorpay requires a unique reference ID. Recover the existing link after a timeout or a concurrent retry.
    const result = await request(merchant, `payment_links?reference_id=${encodeURIComponent(checkout.id)}`);
    link = (result.payment_links || result.items || []).find((item) => item.reference_id === checkout.id);
    if (!link) throw providerFailure();
  }
  return checkoutDetails(link, checkout);
}

function readWebhook(merchant, rawBody, signature) {
  if (!merchant || !Buffer.isBuffer(rawBody) || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature) ||
      !timingSafeEqual(createHmac('sha256', merchant.webhookSecret).update(rawBody).digest(), Buffer.from(signature, 'hex'))) {
    throw AppError.forbidden('Invalid Razorpay webhook signature.');
  }

  let event;
  try { event = JSON.parse(rawBody.toString('utf8')); } catch { throw AppError.badRequest('Invalid webhook JSON.'); }
  if (event?.account_id !== merchant.accountId) throw AppError.forbidden('Unexpected Razorpay account.');
  if (event.event !== 'payment_link.paid') return null;

  const link = event.payload?.payment_link?.entity;
  const payment = event.payload?.payment?.entity;
  const capturedAt = new Date(event.created_at * 1000);
  if (!/^[a-f0-9]{24}$/.test(link?.reference_id || '')) return null;
  if (!linkId.test(link.id || '') ||
      !paymentId.test(payment?.id || '') || !Number.isSafeInteger(payment.amount) || payment.amount <= 0 ||
      !/^[A-Z]{3}$/.test(payment.currency || '') || !Number.isSafeInteger(event.created_at) ||
      !Number.isFinite(capturedAt.getTime()) || link.status !== 'paid' || payment.status !== 'captured') {
    throw AppError.badRequest('Invalid Razorpay capture event.');
  }
  return { link, payment, capturedAt };
}

async function verifyFullRefund(merchant, capture, reference) {
  if (!refundId.test(reference)) throw AppError.badRequest('Enter a Razorpay refund ID.');
  const refund = await request(merchant, `payments/${capture.provider_payment_id}/refunds/${reference}`);
  if (refund.status !== 'processed' || refund.id !== reference || refund.payment_id !== capture.provider_payment_id ||
      refund.amount !== Number(capture.amount_minor) || refund.currency !== capture.currency) {
    throw AppError.conflict('A processed full Razorpay refund is required.');
  }
}

module.exports = { merchantFor, unavailable, getOrCreateLink, readWebhook, verifyFullRefund };
