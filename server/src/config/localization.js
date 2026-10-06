// server/src/config/localization.js
// Platform-level localization defaults and validators.
// These are DEFAULTS, not business rules: institutes and branches override them.
// Effective value resolution: branch override → institute setting → platform default.

const LANGUAGES    = Object.freeze(['en', 'hi']);
const DATE_FORMATS = Object.freeze(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']);
const TIME_FORMATS = Object.freeze(['12h', '24h']);

const PLATFORM_DEFAULTS = Object.freeze({
  language:   'en',
  timezone:   'Asia/Kolkata',
  currency:   'INR',
  dateFormat: 'DD/MM/YYYY',
  timeFormat: '12h',
});

// Keys a branch may override (null = inherit)
const SETTING_KEYS = Object.freeze(Object.keys(PLATFORM_DEFAULTS));

const TIMEZONE_SHAPE = /^[A-Za-z]+(?:[/_][A-Za-z0-9_+-]+)*$/;

/**
 * IANA time zone check. Rejects numeric offsets ("+05:30") and unknown zones.
 */
const isValidTimezone = (value) => {
  if (typeof value !== 'string' || !TIMEZONE_SHAPE.test(value)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
};

const CURRENCIES = (() => {
  try {
    return new Set(Intl.supportedValuesOf('currency'));
  } catch {
    return null; // very old runtime — fall back to shape check
  }
})();

/**
 * ISO-4217 currency check (three upper-case letters known to the runtime).
 */
const isValidCurrency = (value) => {
  if (typeof value !== 'string' || !/^[A-Z]{3}$/.test(value)) return false;
  return CURRENCIES ? CURRENCIES.has(value) : true;
};

module.exports = {
  LANGUAGES,
  DATE_FORMATS,
  TIME_FORMATS,
  PLATFORM_DEFAULTS,
  SETTING_KEYS,
  isValidTimezone,
  isValidCurrency,
};
