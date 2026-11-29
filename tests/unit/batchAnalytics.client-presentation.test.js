// tests/unit/batchAnalytics.client-presentation.test.js
// Unit tests for pure Batch Analytics client presentation formatters & label metadata (Module 35 Sprint 10).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let mod;

describe('Module 35 Sprint 10 — Client Presentation Helpers', () => {
  before(async () => {
    const target = pathToFileURL(
      path.resolve(__dirname, '../../client/src/utils/batchAnalyticsPresentation.js')
    ).href;
    mod = await import(target);
  });

  it('formats nullable percentages and delta points cleanly', () => {
    assert.equal(mod.formatNullablePercent(null), '—');
    assert.equal(mod.formatNullablePercent(undefined), '—');
    assert.equal(mod.formatNullablePercent(84), '84%');
    assert.equal(mod.formatNullablePercent(72.34), '72.3%');

    assert.equal(mod.formatDeltaPoints(null), 'Insufficient history');
    assert.equal(mod.formatDeltaPoints(5), '+5 pts');
    assert.equal(mod.formatDeltaPoints(-3.2), '-3.2 pts');
    assert.equal(mod.formatDeltaPoints(0), '0 pts');
  });

  it('exports stable dropdown options and non-punitive indicator metadata', () => {
    assert.ok(mod.ATTENDANCE_PERIOD_OPTIONS.some((o) => o.value === 'all'));
    assert.ok(mod.ATTENDANCE_PERIOD_OPTIONS.some((o) => o.value === 'custom'));
    assert.ok(mod.COMPARISON_SORT_OPTIONS.some((o) => o.value === 'averagePercentage'));
    assert.equal(mod.ATTENDANCE_BAND_META.healthy.label, 'Healthy');
    assert.equal(mod.INSIGHT_SEVERITY_META.attention.label, 'Follow-Up Suggested');
    assert.equal(mod.STUDENT_FLAG_META.low_attendance.label, 'Low Attendance');
  });
});
