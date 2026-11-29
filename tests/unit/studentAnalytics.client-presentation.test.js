// tests/unit/studentAnalytics.client-presentation.test.js
// Module 34 Sprint 10 — Client Analytics Presentation Helper Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let mod;

before(async () => {
  const fileUrl = pathToFileURL(
    path.resolve(__dirname, '../../client/src/utils/studentAnalyticsPresentation.js')
  ).href;
  mod = await import(fileUrl);
});

describe('Module 34 — Client Student Analytics Helpers', () => {
  it('formats nullable percentages and delta points safely without inventing zero values', () => {
    const { formatDeltaPoints, formatNullablePercent, formatQuestionTypeLabel } = mod;

    assert.equal(formatNullablePercent(null), 'No data');
    assert.equal(formatNullablePercent(undefined), 'No data');
    assert.equal(formatNullablePercent(87.5), '87.5%');
    assert.equal(formatNullablePercent(90), '90%');

    assert.equal(formatDeltaPoints(null), '—');
    assert.equal(formatDeltaPoints(12.5), '+12.5 pts');
    assert.equal(formatDeltaPoints(-4), '-4 pts');

    assert.equal(formatQuestionTypeLabel('single_choice'), 'Single Choice');
    assert.equal(formatQuestionTypeLabel('fill_blank'), 'Fill in Blanks');
  });
});
