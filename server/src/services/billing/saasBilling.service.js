const Subscription = require('../../models/Subscription');
const Plan = require('../../models/Plan');
const { PERMISSIONS, roleHasPermission } = require('../../authorization/permissions');
const AppError = require('../../utils/AppError');
const { computeState } = require('../../subscription/state');
const { addInterval } = require('../../subscription/time');
const { recordEvent } = require('../../subscription/events');
const clock = require('../../subscription/clock');

const GSTIN = /^(0[1-9]|[12][0-9]|3[0-8])[A-Z]{5}[0-9]{4}[A-Z][A-Z0-9]Z[A-Z0-9]$/;
const UTGST_STATES = new Set(['04', '26', '31', '35', '38']);
const MAX_AMOUNT = 1_000_000_000_000;

function sellerDetails() {
  const { DIKSHA_BILLING_NAME: name, DIKSHA_BILLING_ADDRESS: address, DIKSHA_BILLING_GSTIN: gstin,
    DIKSHA_BILLING_SAC: sac, DIKSHA_BILLING_GST_BPS: rate } = process.env;
  if (!name?.trim() || name.trim().length > 200 || !address?.trim() || address.trim().length > 500 ||
      !GSTIN.test(gstin || '') || !/^\d{6}$/.test(sac || '') || !/^\d{1,5}$/.test(rate || '') || Number(rate) > 10000) {
    throw new AppError(503, 'DIKSHA billing is not configured.', { code: 'BILLING_UNAVAILABLE' });
  }
  return { seller: { name: name.trim(), address: address.trim(), gstin, sac, stateCode: gstin.slice(0, 2) }, rate: Number(rate) };
}

function assertBillingAccess(access, platformOnly = false) {
  const permission = platformOnly ? PERMISSIONS.SUBSCRIPTION_MANAGE : PERMISSIONS.SUBSCRIPTION_READ;
  if (!access?.instituteId || !roleHasPermission(access.role, permission)) throw AppError.forbidden();
}

function canIssueInvoices() {
  try { sellerDetails(); return true; } catch { return false; }
}

function billable(sub, now) {
  const state = computeState(sub, now);
  return !sub?.cancelAtPeriodEnd && sub?.currentPeriodEnd && ['active', 'past_due'].includes(state.effectiveStatus);
}

function assertCurrentInvoice(invoice, sub, now) {
  if (invoice.status !== 'open' || !billable(sub, now) || String(sub._id) !== invoice.subscription_id ||
      String(sub.planId) !== invoice.plan_id || new Date(sub.currentPeriodEnd).getTime() !== invoice.quoted_period_end.getTime()) {
    throw AppError.conflict('This invoice no longer matches the current subscription period.', { code: 'STALE_INVOICE' });
  }
}

function invoiceView(row) {
  const unionTerritory = UTGST_STATES.has(row.seller.stateCode);
  const localTax = Number(row.local_tax_minor);
  return {
    id: row.id, number: row.invoice_number, planId: row.plan_id, planName: row.plan_name, interval: row.billing_interval,
    quotedPeriodEnd: row.quoted_period_end, serviceStart: row.service_start, serviceEnd: row.service_end,
    currency: row.currency, subtotalMinor: Number(row.subtotal_minor), totalMinor: Number(row.total_minor),
    taxes: { cgstMinor: Number(row.cgst_minor), sgstMinor: unionTerritory ? 0 : localTax, utgstMinor: unionTerritory ? localTax : 0,
      localTaxName: unionTerritory ? 'UTGST' : 'SGST', igstMinor: Number(row.igst_minor), rateBps: row.tax_rate_bps },
    seller: row.seller, buyer: row.buyer, status: row.status, createdAt: row.created_at, paidAt: row.paid_at,
    checkoutStatus: row.checkout_status || null,
  };
}

function taxMinor(subtotal, rate, divisor) {
  const base = BigInt(divisor);
  return Number((BigInt(subtotal) * BigInt(rate) + base / 2n) / base);
}

async function loadInvoice(client, instituteId, invoiceId) {
  const { rows: [invoice] } = await client.query('SELECT * FROM saas_invoices WHERE institute_id = $1 AND id = $2', [instituteId, invoiceId]);
  if (!invoice) throw AppError.notFound('SaaS invoice not found.');
  return invoice;
}

async function issueInvoice(access, institute, buyerInput) {
  assertBillingAccess(access);
  const instituteId = String(access.instituteId);
  const { seller, rate } = sellerDetails();
  return Subscription.db.transactionForCollection('subscriptions', async (client) => {
    const sub = await Subscription.findOne({ status: { $in: ['active', 'past_due'] } }).byTenant(instituteId).lean();
    if (!billable(sub, clock.now())) throw AppError.conflict('A paid subscription eligible for renewal is required.');

    const { rows: [existing] } = await client.query(`
      SELECT * FROM saas_invoices WHERE institute_id = $1 AND subscription_id = $2 AND plan_id = $3
        AND quoted_period_end = $4 AND status <> 'void'`, [instituteId, String(sub._id), String(sub.planId), sub.currentPeriodEnd]);
    if (existing) return invoiceView(existing);

    const plan = await Plan.findById(sub.planId).lean();
    if (!plan || plan.currency !== 'INR' || !Number.isSafeInteger(plan.priceMinor) || plan.priceMinor <= 0 || plan.priceMinor > MAX_AMOUNT) {
      throw AppError.conflict('Online billing is available for paid INR plans.');
    }

    const { stateCode, gstin, address } = buyerInput;
    if (gstin && (!GSTIN.test(gstin) || !gstin.startsWith(stateCode))) {
      throw AppError.badRequest('Enter a GSTIN registered in the selected billing state.');
    }
    const buyer = { name: institute.legalName || institute.name, address, gstin: gstin || null, stateCode };
    const local = stateCode === seller.stateCode;
    const stateTax = local ? taxMinor(plan.priceMinor, rate, 20000) : 0;
    const igst = local ? 0 : taxMinor(plan.priceMinor, rate, 10000);
    const { rows: [invoice] } = await client.query(`
      INSERT INTO saas_invoices (institute_id, subscription_id, plan_id, plan_name, billing_interval,
        quoted_period_end, currency, subtotal_minor, cgst_minor, local_tax_minor, igst_minor, tax_rate_bps, seller, buyer, created_by)
      VALUES ($1, $2, $3, $4, $5, $6, 'INR', $7, $8, $8, $9, $10, $11, $12, $13)
      RETURNING *`, [instituteId, String(sub._id), String(sub.planId), plan.name, plan.billingInterval, sub.currentPeriodEnd,
      plan.priceMinor, stateTax, igst, rate, seller, buyer, String(access.userId)]);
    return invoiceView(invoice);
  });
}

async function listInvoices(access) {
  assertBillingAccess(access);
  const { rows } = await Subscription.db.pool.query(`
    SELECT i.*, (
      SELECT g.status FROM gateway_checkouts g WHERE g.institute_id = i.institute_id AND g.invoice_id = i.id
        AND (g.status = 'needs_review' OR (g.status IN ('creating', 'open') AND g.expires_at > now()))
      ORDER BY g.created_at DESC LIMIT 1
    ) AS checkout_status
    FROM saas_invoices i WHERE i.institute_id = $1 ORDER BY i.created_at DESC, i.id DESC LIMIT 50`, [String(access.instituteId)]);
  return rows.map(invoiceView);
}

async function getInvoice(access, id) {
  assertBillingAccess(access);
  return invoiceView(await loadInvoice(Subscription.db.pool, String(access.instituteId), id));
}

async function checkoutQuote(client, instituteId, invoiceId) {
  const invoice = await loadInvoice(client, instituteId, invoiceId);
  const sub = await Subscription.findOne({ _id: invoice.subscription_id }).byTenant(instituteId).lean();
  assertCurrentInvoice(invoice, sub, clock.now());
  return { amountMinor: Number(invoice.total_minor), currency: invoice.currency, description: 'DIKSHA subscription renewal' };
}

async function nextInvoiceNumber(client, date) {
  const indiaDate = new Date(date.getTime() + 330 * 60 * 1000);
  const year = indiaDate.getUTCFullYear() - Number(indiaDate.getUTCMonth() < 3);
  const { rows: [{ last_number: seq }] } = await client.query(`
    INSERT INTO saas_invoice_sequences (fiscal_year, last_number) VALUES ($1, 1)
    ON CONFLICT (fiscal_year) DO UPDATE SET last_number = saas_invoice_sequences.last_number + 1
    RETURNING last_number`, [year]);
  if (seq > 9999999) throw new Error('SaaS invoice sequence exhausted');
  return `DK/${String(year).slice(-2)}${String(year + 1).slice(-2)}/${String(seq).padStart(7, '0')}`;
}

async function settleInvoice(client, checkout, capturedAt) {
  return Subscription.db.transactionForCollection('subscriptions', async () => {
    const invoice = await loadInvoice(client, checkout.institute_id, checkout.invoice_id);
    const sub = await Subscription.findOne({ _id: invoice.subscription_id }).byTenant(invoice.institute_id).lean();
    assertCurrentInvoice(invoice, sub, capturedAt);
    const start = new Date(Math.max(capturedAt.getTime(), invoice.quoted_period_end.getTime()));
    const end = addInterval(start, invoice.billing_interval);
    await Subscription.updateOne({ _id: sub._id }, { $set: {
      status: 'active', currentPeriodStart: start, currentPeriodEnd: end, pastDueSince: null, pausedAt: null, updatedBy: null,
    } }).byTenant(invoice.institute_id);
    await recordEvent({
      instituteId: invoice.institute_id, subscriptionId: invoice.subscription_id, type: 'SUBSCRIPTION_RENEWED',
      fromStatus: sub.status, toStatus: 'active', fromPlanId: invoice.plan_id, toPlanId: invoice.plan_id,
      reason: 'A verified SaaS invoice payment renewed the subscription.',
    });

    const number = await nextInvoiceNumber(client, capturedAt);
    await client.query(`UPDATE saas_invoices SET status = 'paid', paid_at = $3, invoice_number = $4, service_start = $5, service_end = $6
      WHERE institute_id = $1 AND id = $2`, [invoice.institute_id, invoice.id, capturedAt, number, start, end]);
  });
}

async function voidInvoice(client, access, id) {
  assertBillingAccess(access, true);
  const instituteId = String(access.instituteId);
  const invoice = await loadInvoice(client, instituteId, id);
  if (invoice.status !== 'open') throw AppError.conflict('Only open invoices can be voided.');
  const { rowCount } = await client.query(`SELECT 1 FROM gateway_checkouts WHERE institute_id = $1 AND invoice_id = $2
    AND (status = 'needs_review' OR (status IN ('creating', 'open') AND expires_at > now()))`, [instituteId, id]);
  if (rowCount) throw AppError.conflict('Resolve the open checkout before voiding this invoice.');
  const { rows: [updated] } = await client.query(`UPDATE saas_invoices SET status = 'void', voided_at = now()
    WHERE institute_id = $1 AND id = $2 RETURNING *`, [instituteId, id]);
  return invoiceView(updated);
}

module.exports = { assertBillingAccess, canIssueInvoices, issueInvoice, listInvoices, getInvoice, checkoutQuote, settleInvoice, voidInvoice };
