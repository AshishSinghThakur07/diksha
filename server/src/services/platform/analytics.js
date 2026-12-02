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
        s.past_due_since, s.updated_at, p.name AS plan
      FROM subscriptions s JOIN institutes i ON i.id = s.institute_id JOIN plans p ON p.id = s.plan_id
      WHERE i.status = 'active' AND s.status IN ('active', 'trialing', 'past_due', 'paused')`);
    return { buckets, subscriptions };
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
  const subscriptions = { active: 0, trialing: 0, past_due: 0, paused: 0 };
  for (const row of response.subscriptions) {
    const status = computeState({ status: row.status, trialEnd: row.trial_end, currentPeriodEnd: row.current_period_end,
      cancelAtPeriodEnd: row.cancel_at_period_end, pastDueSince: row.past_due_since, updatedAt: row.updated_at }, now).effectiveStatus;
    if (!Object.hasOwn(subscriptions, status)) continue;
    subscriptions[status] += 1;
    plans.set(row.plan, (plans.get(row.plan) || 0) + 1);
  }
  const totals = months.reduce((sum, month) => {
    const [settled, net, gst, gross] = numeric(sum.settled + month.settled, sum.net + month.net, sum.gst + month.gst, sum.gross + month.gross);
    return { settled, net, gst, gross };
  }, { settled: 0, net: 0, gst: 0, gross: 0 });
  return { from: start.toISOString().slice(0, 10), to: lastDate, currency: 'INR', months, totals, subscriptions,
    plans: Array.from(plans, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)) };
}

function analyticsCsv(report) {
  return ['month,paid_invoices,subtotal_minor,gst_minor,total_minor',
    ...report.months.map(({ month, settled, net, gst, gross }) => `${month},${settled},${net},${gst},${gross}`)].join('\r\n') + '\r\n';
}

module.exports = { getAnalytics, analyticsCsv };
