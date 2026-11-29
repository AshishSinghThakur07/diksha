// tests/unit/result.client-presentation.test.js
// Module 33 Sprint 10 — Client Result Presentation Helpers & Zod Schema Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let mod;

before(async () => {
  const fileUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/resultPresentation.js')).href;
  mod = await import(fileUrl);
});

describe('Module 33 — Client Result Presentation Helpers', () => {
  it('validates consolidateFormSchema across assessment, quiz, and term modes', () => {
    const { consolidateFormSchema } = mod;

    assert.equal(consolidateFormSchema.safeParse({ mode: 'assessment', assessmentId: '' }).success, false);
    assert.equal(
      consolidateFormSchema.safeParse({
        mode: 'term',
        batchId: '65f1a2b3c4d5e6f7a8b9c0d1',
        assessmentIds: ['65f1a2b3c4d5e6f7a8b9c0d2'],
      }).success,
      true
    );
  });

  it('validates correctionFormSchema reason length and formats scores cleanly', () => {
    const { correctionFormSchema, formatPercentage, formatScorePair } = mod;

    assert.equal(correctionFormSchema.safeParse({ obtainedMarks: 45, reason: 'ok' }).success, false);
    assert.equal(
      correctionFormSchema.safeParse({ obtainedMarks: 45, reason: 'Approved Q3 re-evaluation' }).success,
      true
    );
    assert.equal(formatScorePair(45, 50), '45 / 50');
    assert.equal(formatPercentage(90), '90%');
    assert.equal(formatPercentage(84.25), '84.25%');
  });
});
