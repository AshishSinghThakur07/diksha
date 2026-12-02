const mongoose = require('mongoose');
const defaultClock = require('../../subscription/clock');
const { computeState } = require('../../subscription/state');
const AppError = require('../../utils/AppError');

const numeric = (...values) => values.map((value) => {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new AppError(422, 'The amount exceeds the report precision. Narrow the date range.');
  return number;
});

function period({ from, to }, now) {
  const defaultStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const today = now.toISOString().slice(0, 10);
  const start = new Date(`${from || defaultStart.toISOString().slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${to || today}T00:00:00Z`);
  if ((from && !isDate(from, start)) || (to && !isDate(to, end)) || end < start || end.getTime() - start.getTime() > 366 * 86400000) {
    throw AppError.badRequest('Choose a valid date range of up to 367 inclusive days.');
  }
  const lastDate = end.toISOString().slice(0, 10);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end, lastDate };
}

function isDate(value, parsed) {
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

async function getAnalytics(filters, now = defaultClock.now()) {
  const { start, end, lastDate } = period(filters, now);
  const response = await mongoose.connection.runTransaction(async (db) => {
    const { rows: buckets } = await db.query(`SELECT to_char(date_trunc('month', paid_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
        count(*) AS settled, sum(subtotal_minor) AS net, sum(total_minor - subtotal_minor) AS gst, sum(total_minor) AS gross
      FROM saas_invoices WHERE status = 'paid' AND paid_at >= $1 AND paid_at < $2 GROUP BY 1 ORDER BY 1`, [start, end]);
    const { rows: subscriptions } = await db.query(`SELECT s.status, s.trial_end, s.current_period_end, s.cancel_at_period_end,
        s.past_due_since, s.updated_at, p.name AS plan, p.code AS plan_code, p.price_minor, p.billing_interval, p.currency
      FROM subscriptions s JOIN institutes i ON i.id = s.institute_id JOIN plans p ON p.id = s.plan_id
      WHERE i.status = 'active' AND s.status IN ('active', 'trialing', 'past_due', 'paused')
      AND NOT EXISTS (SELECT 1 FROM users u WHERE u.institute_id = i.id AND u.role = 'super_admin')`);
    const { rows: [growth] } = await db.query(`WITH paid_activity AS (
      SELECT DISTINCT institute_id FROM saas_invoices WHERE status = 'paid' AND paid_at >= $1 AND paid_at < $2
    ), customers_before AS (
      SELECT DISTINCT institute_id FROM saas_invoices WHERE status = 'paid' AND paid_at < $1
    ), trial_cohort AS (
      SELECT DISTINCT e.subscription_id FROM subscription_events e
      WHERE e.type = 'TRIAL_STARTED' AND e.created_at >= $1 AND e.created_at < $2
    )
    SELECT
      (SELECT count(*) FROM institutes i WHERE i.created_at >= $1 AND i.created_at < $2
        AND NOT EXISTS (SELECT 1 FROM users u WHERE u.institute_id = i.id AND u.role = 'super_admin')) AS institutes_joined,
      (SELECT count(*) FROM customers_before) AS prior_customers,
      (SELECT count(*) FROM customers_before JOIN paid_activity USING (institute_id)) AS returning_customers,
      (SELECT count(*) FROM trial_cohort) AS trials_started,
      (SELECT count(*) FROM trial_cohort t WHERE EXISTS (
        SELECT 1 FROM saas_invoices i WHERE i.subscription_id = t.subscription_id AND i.status = 'paid' AND i.paid_at < $2
      )) AS trials_converted,
      (SELECT count(DISTINCT e.institute_id) FROM subscription_events e JOIN customers_before c USING (institute_id)
        WHERE e.type IN ('SUBSCRIPTION_EXPIRED', 'SUBSCRIPTION_CANCELLED')
          AND e.created_at >= $1 AND e.created_at < $2
          AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.institute_id = e.institute_id AND s.status = 'active'
            AND s.current_period_start < $2 AND s.current_period_end >= $2)) AS lost_customers`, [start, end]);
    const { rows: refunds } = await db.query(`SELECT to_char(date_trunc('month', c.resolved_at AT TIME ZONE 'UTC'), 'YYYY-MM') AS month,
      count(*) AS refunds, sum(c.amount_minor) AS refunded FROM gateway_captures c
      JOIN gateway_checkouts g ON g.institute_id = c.institute_id AND g.id = c.checkout_id AND g.merchant_id = c.merchant_id
      WHERE c.status = 'refunded' AND g.invoice_id IS NOT NULL AND c.resolved_at >= $1 AND c.resolved_at < $2 GROUP BY 1`, [start, end]);
    const { rows: engagement } = await db.query(`SELECT feature, count(DISTINCT institute_id)::int AS institutes,
      count(*)::int AS institute_days FROM platform_usage_daily
      WHERE usage_date >= $1::date AND usage_date < $2::date AND usage_date >= (now() AT TIME ZONE 'UTC')::date - 89
      GROUP BY feature HAVING count(DISTINCT institute_id) >= 5 ORDER BY feature`,
    [start.toISOString().slice(0, 10), end.toISOString().slice(0, 10)]);
    return { buckets, subscriptions, growth, refunds, engagement };
  }, { repeatableRead: true });

  const actual = new Map(response.buckets.map((bucket) => [bucket.month, bucket]));
  const months = [];
  const first = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
  for (const cursor = first; cursor < end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
    const month = cursor.toISOString().slice(0, 7);
    const bucket = actual.get(month);
    const [settled, net, gst, gross] = bucket ? numeric(bucket.settled, bucket.net, bucket.gst, bucket.gross) : [0, 0, 0, 0];
    months.push({ month, settled, net, gst, gross });
  }

  const plans = new Map();
  let annualMinor = 0n;
  const subscriptions = { active: 0, trialing: 0, past_due: 0, paused: 0 };
  for (const row of response.subscriptions) {
    const status = computeState({ status: row.status, trialEnd: row.trial_end, currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: row.cancel_at_period_end, pastDueSince: row.past_due_since, updatedAt: row.updated_at }, now).effectiveStatus;
    if (!Object.hasOwn(subscriptions, status)) continue;
    subscriptions[status] += 1;
    if (status === 'active' && row.currency === 'INR' && row.price_minor) {
      const [price] = numeric(row.price_minor);
      annualMinor += BigInt(price) * (row.billing_interval === 'yearly' ? 1n : 12n);
    }
    const plan = plans.get(row.plan_code) || { code: row.plan_code, name: row.plan, count: 0 };
    plan.count += 1;
    plans.set(row.plan_code, plan);
  }
  const totals = months.reduce((sum, month) => {
    const [settled, net, gst, gross] = numeric(sum.settled + month.settled, sum.net + month.net, sum.gst + month.gst, sum.gross + month.gross);
    return { settled, net, gst, gross };
  }, { settled: 0, net: 0, gst: 0, gross: 0 });
  const [mrr, arr] = numeric((annualMinor + 6n) / 12n, annualMinor);
  const growth = Object.fromEntries(Object.entries(response.growth).map(([key, value]) => [key, numeric(value)[0]]));
  const refundHistory = response.refunds.map(({ month, refunds, refunded }) => ({
    month, count: numeric(refunds)[0], amount: numeric(refunded)[0],
  }));
  const [refunded] = numeric(refundHistory.reduce((sum, row) => sum + row.amount, 0));
  return { from: start.toISOString().slice(0, 10), to: lastDate, currency: 'INR', months, totals, subscriptions,
    recurring: { mrr, arr }, growth, refundHistory, refunded, engagement: response.engagement,
    plans: Array.from(plans.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name) || a.code.localeCompare(b.code)) };
}

function analyticsCsv(report) {
  const refunds = new Map(report.refundHistory.map((row) => [row.month, row]));
  return ['month,paid_invoices,subtotal_minor,gst_minor,total_minor,refunds,refunded_minor',
    ...report.months.map(({ month, settled, net, gst, gross }) =>
      `${month},${settled},${net},${gst},${gross},${refunds.get(month)?.count || 0},${refunds.get(month)?.amount || 0}`)].join('\r\n') + '\r\n';
}

module.exports = { getAnalytics, analyticsCsv };
