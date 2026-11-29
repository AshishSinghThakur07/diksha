// tests/unit/fee.client-presentation.test.js
// Unit tests for pure Fee client presentation formatters & status metadata (Module 36 Sprint 8).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let mod;

describe('Module 36 Sprint 8 — Fee Client Presentation Helpers', () => {
  before(async () => {
    const target = pathToFileURL(
      path.resolve(__dirname, '../../client/src/utils/feePresentation.js')
    ).href;
    mod = await import(target);
  });

  it('converts major/minor amounts accurately and formats INR currency cleanly', () => {
    assert.equal(mod.toMinorUnits(1234.56), 123456);
    assert.equal(mod.fromMinorUnits(123456), 1234.56);
    assert.equal(mod.toMinorUnits(-10), 0);

    const formatted = mod.formatCurrencyMinor(500000, 'INR');
    assert.ok(formatted.includes('5,000.00'));
    assert.equal(mod.formatDateShort(null), '—');
  });

  it('provides status badges and dropdown metadata for structures, student fees & concessions', () => {
    assert.equal(mod.FEE_STRUCTURE_STATUS_META.active.label, 'Active');
    assert.equal(mod.STUDENT_FEE_STATUS_META.overdue.variant, 'danger');
    assert.equal(mod.INSTALLMENT_STATUS_META.paid.variant, 'success');
    assert.ok(mod.FEE_COMPONENT_TYPE_OPTIONS.some((c) => c.value === 'tuition'));
    assert.ok(mod.CONCESSION_TYPE_OPTIONS.some((c) => c.value === 'scholarship'));
  });
});
