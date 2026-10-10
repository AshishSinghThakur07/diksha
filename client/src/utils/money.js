// client/src/utils/money.js
// Money is an INTEGER count of the currency's minor unit (INR paise, USD cents, JPY yen) — the same representation the
// API uses. No floating-point arithmetic is performed on amounts; a float appears only at the very end, for display.
// Pure (no imports) so it can be unit-tested in Node and kept in step with server/src/subscription/money.js.

export const MAX_PRICE_MINOR = 1_000_000_000_000;

const isCurrencyCode = (currency) => typeof currency === 'string' && /^[A-Z]{3}$/.test(currency);

/** Minor-unit digits of a currency (INR 2, JPY 0, KWD 3). Unknown / malformed currency → null. */
export const currencyExponent = (currency) => {
  if (!isCurrencyCode(currency)) return null;
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
  } catch {
    return null;
  }
};

export const isValidMinor = (value) => Number.isSafeInteger(value) && value >= 0 && value <= MAX_PRICE_MINOR;

/** formatMoney(99900, 'INR') → "₹999.00". Empty string when the amount or currency is not valid. */
export const formatMoney = (minor, currency, locale = 'en-IN') => {
  const exponent = currencyExponent(currency);
  if (exponent === null || !isValidMinor(minor)) return '';
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 10 ** exponent);
};

/**
 * Parse what a person typed ("999", "999.5", "999.50") into minor units WITHOUT floats.
 * @returns {number|null} null when the text is not a valid amount for the currency
 */
export const parseMajorToMinor = (text, currency) => {
  const exponent = currencyExponent(currency);
  if (exponent === null || typeof text !== 'string') return null;
  const match = /^(\d{1,12})(?:\.(\d+))?$/.exec(text.trim());
  if (!match) return null;
  const fraction = match[2] || '';
  if (fraction.length > exponent) return null;
  const minor = Number(`${match[1]}${fraction.padEnd(exponent, '0')}`);
  return isValidMinor(minor) ? minor : null;
};

/** The editable text for stored minor units: 99900 INR → "999.00", 500 JPY → "500". Empty for null / invalid. */
export const minorToMajorText = (minor, currency) => {
  const exponent = currencyExponent(currency);
  if (exponent === null || !isValidMinor(minor)) return '';
  if (exponent === 0) return String(minor);
  const digits = String(minor).padStart(exponent + 1, '0');
  return `${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`;
};
