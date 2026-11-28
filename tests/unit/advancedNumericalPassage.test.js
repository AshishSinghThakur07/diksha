// tests/unit/advancedNumericalPassage.test.js
// Module 28 Sprint 06 — Numerical Tolerance/Range & Comprehension Passage Sub-Question Evaluation Unit Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const npEngine = src('services/questions/numericalPassage.engine');

describe('Module 28 Sprint 06 — Numerical & Passage Engines', () => {
  it('evaluates numerical exact+tolerance and closed ranges cleanly and rejects non-numeric/disallowed negative values', () => {
    const tolQ = {
      questionType: 'numerical',
      marks: 4,
      negativeMarks: 1,
      typeConfig: { numerical: { allowNegative: false, decimalPrecision: 2 } },
      answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 9.81, tolerance: 0.05 } },
    };

    assert.equal(npEngine.evaluateNumericalResponse({ question: tolQ, response: { numericalValue: '9.85' } }).awardedMarks, 4);
    assert.equal(npEngine.evaluateNumericalResponse({ question: tolQ, response: { numericalValue: 9.95 } }).awardedMarks, -1);

    assert.throws(
      () => npEngine.validateNumericalResponse({ question: tolQ, response: { numericalValue: '-2' } }),
      /Negative values are not allowed/
    );
    assert.throws(
      () => npEngine.validateNumericalResponse({ question: tolQ, response: { numericalValue: 'abc' } }),
      /not a valid numeric/
    );

    const rangeQ = {
      questionType: 'numerical',
      marks: 3,
      negativeMarks: 0,
      answerKey: { numericalKey: { comparisonMode: 'range', minValue: 10, maxValue: 12.5 } },
    };
    assert.equal(npEngine.evaluateNumericalResponse({ question: rangeQ, response: { numericalValue: 12.5 } }).isCorrect, true);
    assert.equal(npEngine.evaluateNumericalResponse({ question: rangeQ, response: { numericalValue: 12.6 } }).isCorrect, false);
  });

  it('evaluates composite passage questions spanning MCQ, numerical, fill_blank, and manual sub-questions', () => {
    const passageQ = {
      questionType: 'passage',
      marks: 10,
      typeConfig: {
        passage: { passageText: 'An object of mass 2 kg moves at 5 m/s.' },
        subQuestions: [
          {
            subId: 'sq1',
            questionType: 'single_choice',
            questionText: 'Formula for kinetic energy?',
            options: [{ optionId: 'a', text: '0.5 m v^2' }, { optionId: 'b', text: 'm g h' }],
            marks: 2,
          },
          {
            subId: 'sq2',
            questionType: 'numerical',
            questionText: 'Compute KE in Joules.',
            marks: 4,
          },
          {
            subId: 'sq3',
            questionType: 'descriptive',
            questionText: 'Discuss energy conservation during free fall.',
            marks: 4,
          },
        ],
      },
      answerKey: {
        subQuestionKeys: [
          { subId: 'sq1', correctOptionIds: ['a'] },
          { subId: 'sq2', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 25, tolerance: 0 } },
          { subId: 'sq3', rubric: 'PE converts to KE' },
        ],
      },
    };

    const evalRes = npEngine.evaluateCompositeQuestionResponse({
      question: passageQ,
      response: {
        subResponses: {
          sq1: { selectedOptionIds: ['a'] },
          sq2: { numericalValue: 25 },
          sq3: { textResponse: 'Potential energy transforms into kinetic energy.' },
        },
      },
    });

    assert.equal(evalRes.evaluationStatus, 'partially_evaluated');
    assert.equal(evalRes.requiresManualReview, true);
    assert.equal(evalRes.pendingManualSubCount, 1);
    assert.equal(evalRes.awardedMarks, 6); // 2 + 4 auto marks awarded pending manual grading of sq3
    assert.equal(evalRes.rawResponse.subResponses.sq3.textResponse, 'Potential energy transforms into kinetic energy.');
  });
});
