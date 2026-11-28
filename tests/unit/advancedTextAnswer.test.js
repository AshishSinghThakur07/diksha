// tests/unit/advancedTextAnswer.test.js
// Module 28 Sprint 04 — Short, Long & Descriptive Evaluation, Word Limits & Manual History Preservation Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const textEngine = src('services/questions/textAnswer.engine');

describe('Module 28 Sprint 04 — Text & Descriptive Answer Engine', () => {
  it('supports hybrid short_answer auto-match and preserves manual review for unmatched or descriptive items', () => {
    const hybridShort = {
      questionType: 'short_answer',
      marks: 3,
      answerKey: { acceptedAnswers: ['Mitosis'], caseSensitive: false, trimWhitespace: true, rubric: '3 marks' },
    };

    const autoOk = textEngine.evaluateTextAnswerResponse({
      question: hybridShort,
      response: { textResponse: '  mitosis  ' },
    });
    assert.equal(autoOk.evaluationStatus, 'auto_graded');
    assert.equal(autoOk.requiresManualReview, false);
    assert.equal(autoOk.awardedMarks, 3);

    const proseFallback = textEngine.evaluateTextAnswerResponse({
      question: hybridShort,
      response: { textResponse: 'Equational cell division producing identical daughter cells.' },
    });
    assert.equal(proseFallback.evaluationStatus, 'pending_manual_review');
    assert.equal(proseFallback.requiresManualReview, true);
    assert.equal(proseFallback.rawResponse.textResponse, 'Equational cell division producing identical daughter cells.');

    // Long & descriptive answers ALWAYS go to manual review without unsafe automatic grading
    const descQ = {
      questionType: 'descriptive',
      marks: 10,
      typeConfig: { minWordCount: 5, maxWordCount: 50 },
      answerKey: { sampleAnswer: 'Full derivation...' },
    };
    const descEval = textEngine.evaluateTextAnswerResponse({
      question: descQ,
      response: { textResponse: 'Brief incomplete note.' },
    });
    assert.equal(descEval.evaluationStatus, 'pending_manual_review');
    assert.equal(descEval.wordCount, 3);
    assert.equal(descEval.wordLimitWarnings.length, 1);

    // Exceeding maxWordCount throws clean validation error
    const tooManyWords = Array.from({ length: 55 }, () => 'word').join(' ');
    assert.throws(
      () => textEngine.validateTextAnswerResponse({ question: descQ, response: { textResponse: tooManyWords } }),
      /maximum allowed word count/
    );
  });

  it('preserves immutable rawResponse and builds an audit trail across manual evaluation updates', () => {
    const descEval = textEngine.evaluateTextAnswerResponse({
      question: { questionType: 'long_answer', marks: 5 },
      response: { textResponse: 'Student original submission text.' },
    });

    const firstGrade = textEngine.applyManualGradeRecord({
      existingEvaluation: descEval,
      awardedMarks: 3.5,
      feedback: 'Good derivation, missed final unit.',
      reviewerId: 'tutor_1',
    });
    assert.equal(firstGrade.evaluationStatus, 'manually_evaluated');
    assert.equal(firstGrade.awardedMarks, 3.5);
    assert.equal(firstGrade.rawResponse.textResponse, 'Student original submission text.');
    assert.equal(firstGrade.manualReviewHistory.length, 1);

    // Second revision (re-evaluation) keeps history + original response
    const revisedGrade = textEngine.applyManualGradeRecord({
      existingEvaluation: firstGrade,
      awardedMarks: 4,
      feedback: 'Added 0.5 partial credit after review.',
      reviewerId: 'admin_1',
    });
    assert.equal(revisedGrade.manualReviewHistory.length, 2);
    assert.equal(revisedGrade.manualReviewHistory[1].previousMarks, 3.5);
    assert.equal(revisedGrade.rawResponse.textResponse, 'Student original submission text.');

    // Cannot award > maxMarks or negative
    assert.throws(
      () => textEngine.applyManualGradeRecord({ existingEvaluation: descEval, awardedMarks: 6, reviewerId: 'tutor_1' }),
      /between 0 and 5/
    );
  });
});
