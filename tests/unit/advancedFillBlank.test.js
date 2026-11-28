// tests/unit/advancedFillBlank.test.js
// Module 28 Sprint 03 — Fill-in-the-Blanks Normalization, Multi-Blank Partial Scoring & XSS Guard Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const fillEngine = src('services/questions/fillBlank.engine');

describe('Module 28 Sprint 03 — Fill-in-the-Blanks Validation & Evaluation', () => {
  it('evaluates classic single-blank case-insensitively with whitespace normalization and case-sensitively when configured', () => {
    const qInsensitive = {
      questionType: 'fill_blank',
      marks: 4,
      negativeMarks: 1,
      answerKey: { acceptedAnswers: ['Carbon Dioxide', 'CO2'], caseSensitive: false, trimWhitespace: true },
    };

    const ok = fillEngine.evaluateFillBlankResponse({
      question: qInsensitive,
      response: { textResponse: '  carbon   dioxide  ' },
    });
    assert.equal(ok.evaluationStatus, 'correct');
    assert.equal(ok.awardedMarks, 4);

    const wrong = fillEngine.evaluateFillBlankResponse({
      question: qInsensitive,
      response: { textResponse: 'Oxygen' },
    });
    assert.equal(wrong.evaluationStatus, 'incorrect');
    assert.equal(wrong.awardedMarks, -1);

    const caseSensitiveQ = {
      questionType: 'fill_blank',
      marks: 2,
      negativeMarks: 0,
      answerKey: { acceptedAnswers: ['NaCl'], caseSensitive: true, trimWhitespace: true },
    };
    assert.equal(
      fillEngine.evaluateFillBlankResponse({ question: caseSensitiveQ, response: { textResponse: 'nacl' } }).evaluationStatus,
      'incorrect'
    );
    assert.equal(
      fillEngine.evaluateFillBlankResponse({ question: caseSensitiveQ, response: { textResponse: 'NaCl' } }).evaluationStatus,
      'correct'
    );
  });

  it('evaluates multi-blank fill_blank with optional partial marking and rejects unknown blank IDs & XSS', () => {
    const multiBlankQ = {
      questionType: 'fill_blank',
      marks: 4,
      negativeMarks: 1,
      partialMarkingAllowed: true,
      typeConfig: {
        blanks: [
          { blankId: 'b1', label: 'Capital of Japan' },
          { blankId: 'b2', label: 'Currency' },
        ],
      },
      answerKey: {
        blankAnswers: [
          { blankId: 'b1', acceptedAnswers: ['Tokyo'], caseSensitive: false, trimWhitespace: true },
          { blankId: 'b2', acceptedAnswers: ['Yen', 'JPY'], caseSensitive: false, trimWhitespace: true },
        ],
      },
    };

    const partial = fillEngine.evaluateFillBlankResponse({
      question: multiBlankQ,
      response: { blankResponses: { b1: 'tokyo', b2: 'Dollar' } },
    });
    assert.equal(partial.evaluationStatus, 'partial');
    assert.equal(partial.awardedMarks, 2);

    const exact = fillEngine.evaluateFillBlankResponse({
      question: multiBlankQ,
      response: { blankResponses: { b1: 'Tokyo', b2: 'JPY' } },
    });
    assert.equal(exact.evaluationStatus, 'correct');
    assert.equal(exact.awardedMarks, 4);

    assert.throws(
      () => fillEngine.validateFillBlankResponse({ question: multiBlankQ, response: { blankResponses: { b99: 'x' } } }),
      /Unknown blank identifier/
    );
    assert.throws(
      () =>
        fillEngine.validateFillBlankResponse({
          question: multiBlankQ,
          response: { blankResponses: { b1: '<script>alert(1)</script>' } },
        }),
      /unsafe script/
    );
  });
});
