// server/src/subscription/money.js
// Money is stored as an INTEGER count of the currency's minor unit (INR paise, USD cents, JPY yen…).
// No floating-point arithmetic is ever performed on amounts; floats appear only at the very end, for display.
//
//   ₹999.00  ⇄  99900 (INR, exponent 2)       ¥500 ⇄ 500 (JPY, exponent 0)       KWD 1.500 ⇄ 1500 (exponent 3)

const { isValidCurrency } = require('../config/localization');
const { MAX_PRICE_MINOR } = require('./constants');

/** Number of minor-unit digits for a currency (INR 2, JPY 0, KWD 3). Unknown currency → null. */
const currencyExponent = (currency) => {
  if (!isValidCurrency(currency)) return null;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    return null;
  }
};

/** A valid stored amount: a safe, non-negative integer within the sanity bound. */
const isValidMinor = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_PRICE_MINOR;

/**
 * Format minor units for display.  formatMoney(99900, 'INR') → "₹999.00".
 * The only place a float is used (display only).
 */
const formatMoney = (minor, currency, locale = 'en-IN') => {
  const exponent = currencyExponent(currency);
  if (exponent === null || !isValidMinor(minor)) return '';
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 10 ** exponent);
};

/**
 * Parse a decimal STRING typed by a person ("999", "999.5", "999.50") into minor units WITHOUT floats.
 * Returns null when the text is not a valid amount for the currency (too many decimals, negative, junk).
 */
const parseMajorToMinor = (text, currency) => {
  const exponent = currencyExponent(currency);
  if (exponent === null || typeof text !== 'string') return null;
  const match = /^(\d{1,12})(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const fraction = match[2] || '';
  if (fraction.length > exponent) return null;
  const minor = Number(`${match[1]}${fraction.padEnd(exponent, '0')}`);
  return isValidMinor(minor) ? minor : null;
};

module.exports = { currencyExponent, isValidMinor, formatMoney, parseMajorToMinor };
