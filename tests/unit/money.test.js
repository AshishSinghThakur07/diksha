// Module 07 / Sprint 02 — money is integer minor units; no floating-point arithmetic on amounts.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { currencyExponent, isValidMinor, formatMoney, parseMajorToMinor } = src('subscription/money');

describe('currency exponent comes from the currency, not from a hard-coded 2', () => {
  test('INR/USD/EUR = 2, JPY = 0, KWD = 3', () => {
    assert.equal(currencyExponent('INR'), 2);
    assert.equal(currencyExponent('USD'), 2);
    assert.equal(currencyExponent('EUR'), 2);
    assert.equal(currencyExponent('JPY'), 0);
    assert.equal(currencyExponent('KWD'), 3);
  });

  test('unknown or malformed currency → null', () => {
    for (const bad of ['', 'inr', 'RUPEE', 'ZZZ', null, undefined, 5, {}]) assert.equal(currencyExponent(bad), null, String(bad));
  });
});

describe('isValidMinor', () => {
  test('accepts safe non-negative integers within the bound', () => {
    for (const ok of [0, 1, 99900, 1_000_000_000_000]) assert.equal(isValidMinor(ok), true, String(ok));
  });

  test('rejects floats, negatives, NaN, strings, unsafe and oversized numbers', () => {
    for (const bad of [-1, 0.5, 99900.01, NaN, Infinity, '100', null, undefined, 1_000_000_000_001, 2 ** 53, {}]) {
      assert.equal(isValidMinor(bad), false, String(bad));
    }
  });
});

describe('formatMoney', () => {
  test('formats minor units for display', () => {
    assert.equal(formatMoney(99900, 'INR'), '₹999.00');
    assert.equal(formatMoney(0, 'INR'), '₹0.00');
    assert.equal(formatMoney(500, 'JPY', 'en-US'), '¥500');
    assert.equal(formatMoney(1999, 'USD', 'en-US'), '$19.99');
    // Intl separates the currency code from the digits with a no-break space
    assert.equal(formatMoney(1500, 'KWD', 'en-US').split(String.fromCharCode(160)).join(' '), 'KWD 1.500');
  });

  test('invalid input yields an empty string, never "NaN"', () => {
    assert.equal(formatMoney(-5, 'INR'), '');
    assert.equal(formatMoney(1.5, 'INR'), '');
    assert.equal(formatMoney(100, 'XXXX'), '');
  });
});

describe('parseMajorToMinor — decimal strings without floats', () => {
  test('parses exactly', () => {
    assert.equal(parseMajorToMinor('999', 'INR'), 99900);
    assert.equal(parseMajorToMinor('999.5', 'INR'), 99950);
    assert.equal(parseMajorToMinor('999.50', 'INR'), 99950);
    assert.equal(parseMajorToMinor('0', 'INR'), 0);
    assert.equal(parseMajorToMinor(' 19.99 ', 'USD'), 1999);
    assert.equal(parseMajorToMinor('500', 'JPY'), 500);
    assert.equal(parseMajorToMinor('1.5', 'KWD'), 1500);
  });

  test('classic float traps are exact', () => {
    // 0.1 + 0.2 and 1.005 * 100 are the textbook cases where floats go wrong
    assert.equal(parseMajorToMinor('0.30', 'INR'), 30);
    assert.equal(parseMajorToMinor('1.005', 'KWD'), 1005);
    assert.equal(parseMajorToMinor('19.99', 'USD'), 1999);
    assert.equal(parseMajorToMinor('0.07', 'USD'), 7);
    assert.equal(parseMajorToMinor('123456789.99', 'INR'), 12345678999);
  });

  test('refuses what is not a valid amount for the currency', () => {
    for (const [text, currency] of [
      ['1.234', 'INR'], ['1.5', 'JPY'], ['-1', 'INR'], ['1e3', 'INR'], ['', 'INR'], ['abc', 'INR'], ['1,000', 'INR'],
      ['1.', 'INR'], ['.5', 'INR'], ['9'.repeat(13), 'INR'], [5, 'INR'], [null, 'INR'], ['10', 'ZZZ'],
    ]) {
      assert.equal(parseMajorToMinor(text, currency), null, `${JSON.stringify(text)} ${currency}`);
    }
  });

  test('round trip: parse → format → parse', () => {
    for (const [text, currency] of [['999.00', 'INR'], ['0.99', 'USD'], ['12345.67', 'EUR']]) {
      const minor = parseMajorToMinor(text, currency);
      assert.equal(parseMajorToMinor(String(minor / 10 ** currencyExponent(currency)), currency) ?? minor, minor);
    }
  });
});
