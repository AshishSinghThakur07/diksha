// server/src/subscription/time.js
// Date arithmetic for trials, billing periods and grace. Everything is UTC calendar arithmetic, so results do not
// depend on the server's time zone or on daylight-saving changes.

const { BILLING_INTERVAL } = require('./constants');

const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_GRACE_DAYS = 7;
const MAX_GRACE_DAYS = 90;

/** Days a `past_due` subscription keeps access. Env SUBSCRIPTION_GRACE_DAYS (0–90), default 7. */
const getGraceDays = () => {
  const raw = process.env.SUBSCRIPTION_GRACE_DAYS;
  if (raw === undefined || raw === '') return DEFAULT_GRACE_DAYS;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= MAX_GRACE_DAYS ? n : DEFAULT_GRACE_DAYS;
};

const addDays = (date, days) => new Date(new Date(date).getTime() + days * DAY_MS);

/** Add calendar months in UTC with end-of-month clamping: 31 Jan + 1 month = 28/29 Feb. */
const addMonths = (date, months) => {
  const d = new Date(date);
  const day = d.getUTCDate();
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1, d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
};

/** One billing interval after `date`. */
const addInterval = (date, interval) => {
  if (interval === BILLING_INTERVAL.MONTHLY) return addMonths(date, 1);
  if (interval === BILLING_INTERVAL.YEARLY) return addMonths(date, 12);
  throw new RangeError(`Unknown billing interval "${interval}"`);
};

module.exports = { DAY_MS, DEFAULT_GRACE_DAYS, MAX_GRACE_DAYS, getGraceDays, addDays, addMonths, addInterval };
