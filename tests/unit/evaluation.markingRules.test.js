// tests/unit/evaluation.markingRules.test.js
// Module 31 Sprint 05 — Positive, Negative, Partial Proportional/Net, Unanswered Deductions, Tolerance & Rounding Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('crypto');
const { src } = require('../helpers/server');

const policySvc = src('services/evaluation/evaluationPolicy.service');
const gradingSvc = src('services/evaluation/evaluationGrading.service');

const oid = () => randomBytes(12).toString('hex');

describe('Module 31 Sprint 05 — Negative, Partial, Unanswered, Composite & Rounding Marking Rules', () => {
  it('applies multiple_choice partial_proportional, partial_net, zero wrong-penalty & all-or-nothing accurately', () => {
    const baseAq = {
      questionId: oid(),
      questionType: 'multiple_choice',
      marks: 4,
      negativeMarks: 1,
      partialMarkingAllowed: true,
      questionSnapshot: {
        questionText: 'Select A and B',
        options: [
          { optionId: 'a', text: 'A' },
          { optionId: 'b', text: 'B' },
          { optionId: 'c', text: 'C' },
          { optionId: 'd', text: 'D' },
        ],
      },
      snapshotAnswerKey: { correctOptionIds: ['a', 'b'] },
    };

    const propPolicy = policySvc.resolveAssessmentPolicySnapshot({
      attempt: { assessmentSnapshot: {} },
      overrides: { partialMarkingMode: 'partial_proportional', roundDecimals: 2 },
    });
    // 1 of 2 correct, 0 wrong -> 2.0 marks (partial)
    const propHalf = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: baseAq,
      responseDoc: { responsePayload: { selectedOptionIds: ['a'] } },
      policySnapshot: propPolicy,
    });
    assert.equal(propHalf.status, 'partial');
    assert.equal(propHalf.awardedMarks, 2);

    // 1 correct + 1 wrong under proportional with negative_marks -> -1
    const propWrong = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: baseAq,
      responseDoc: { responsePayload: { selectedOptionIds: ['a', 'c'] } },
      policySnapshot: propPolicy,
    });
    assert.equal(propWrong.status, 'incorrect');
    assert.equal(propWrong.awardedMarks, -1);
    assert.equal(propWrong.negativeMarksApplied, 1);

    // 1 correct + 1 wrong under partial_net -> (4/2)*1 - 1*1 = +1.0 (partial)
    const netPolicy = policySvc.resolveAssessmentPolicySnapshot({
      attempt: { assessmentSnapshot: {} },
      overrides: { partialMarkingMode: 'partial_net', roundDecimals: 3 },
    });
    const netScore = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: baseAq,
      responseDoc: { responsePayload: { selectedOptionIds: ['a', 'c'] } },
      policySnapshot: netPolicy,
    });
    assert.equal(netScore.status, 'partial');
    assert.equal(netScore.awardedMarks, 1);

    // All-or-nothing ignores partialMarkingAllowed=true if aqRow forbids partial marking
    const strictAq = { ...baseAq, partialMarkingAllowed: false };
    const strictPartial = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: strictAq,
      responseDoc: { responsePayload: { selectedOptionIds: ['a'] } },
      policySnapshot: propPolicy,
    });
    assert.equal(strictPartial.status, 'incorrect');
    assert.equal(strictPartial.awardedMarks, -1);
  });

  it('enforces unansweredPolicy, matching/ordering partial & negative deductions, numerical ranges, and composite passage hybrid totals', () => {
    const deductPolicy = policySvc.resolveAssessmentPolicySnapshot({
      attempt: { assessmentSnapshot: {} },
      overrides: { unansweredPolicy: 'deduct_negative' },
    });

    const unansweredMcq = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'single_choice',
        marks: 4,
        negativeMarks: 1,
        questionSnapshot: { questionText: 'Skipped', options: [{ optionId: '1', text: 'X' }, { optionId: '2', text: 'Y' }] },
        snapshotAnswerKey: { correctOptionIds: ['1'] },
      },
      responseDoc: null,
      policySnapshot: deductPolicy,
    });
    assert.equal(unansweredMcq.status, 'unanswered');
    assert.equal(unansweredMcq.awardedMarks, -1);
    assert.equal(unansweredMcq.negativeMarksApplied, 1);

    // Unanswered subjective manual question never incurs negative penalty
    const unansweredManual = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'descriptive',
        evaluationMethod: 'manual',
        marks: 10,
        negativeMarks: 2,
        questionSnapshot: { questionText: 'Essay' },
      },
      responseDoc: null,
      policySnapshot: deductPolicy,
    });
    assert.equal(unansweredManual.awardedMarks, 0);
    assert.equal(unansweredManual.requiresManualReview, false);

    // Partial matching credit (1 of 2 matched) & wrong numerical range penalty
    const basePolicy = policySvc.resolveAssessmentPolicySnapshot({ attempt: { assessmentSnapshot: {} } });
    const matchPartial = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'matching',
        marks: 4,
        negativeMarks: 1,
        partialMarkingAllowed: true,
        questionSnapshot: {
          questionText: 'Match',
          typeConfig: { matching: { leftItems: [{ itemId: 'L1', text: 'A' }, { itemId: 'L2', text: 'B' }], rightItems: [{ itemId: 'R1', text: '1' }, { itemId: 'R2', text: '2' }] } },
        },
        snapshotAnswerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
      },
      responseDoc: { responsePayload: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }] } },
      policySnapshot: basePolicy,
    });
    assert.equal(matchPartial.status, 'partial');
    assert.equal(matchPartial.awardedMarks, 2);

    const numOut = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'numerical',
        marks: 3,
        negativeMarks: 0.75,
        questionSnapshot: { questionText: 'Range 10..12', typeConfig: { numerical: {} } },
        snapshotAnswerKey: { numericalKey: { comparisonMode: 'range', minValue: 10, maxValue: 12 } },
      },
      responseDoc: { responsePayload: { numericalValue: 9.5 } },
      policySnapshot: basePolicy,
    });
    assert.equal(numOut.status, 'incorrect');
    assert.equal(numOut.awardedMarks, -0.75);

    // Composite passage: auto sub-question (2 marks correct) + descriptive sub-question (3 marks pending_review)
    const composite = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'passage',
        evaluationMethod: 'hybrid',
        marks: 5,
        questionSnapshot: {
          questionText: 'Passage',
          typeConfig: {
            passage: { passageText: 'Reading comprehension text' },
            subQuestions: [
              { subId: 's1', questionType: 'numerical', questionText: 'Value?', marks: 2 },
              { subId: 's2', questionType: 'descriptive', questionText: 'Summarize', marks: 3 },
            ],
          },
        },
        snapshotAnswerKey: {
          subQuestionKeys: [
            { subId: 's1', numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 42, tolerance: 0 } },
            { subId: 's2', rubric: 'Summary rubric' },
          ],
        },
      },
      responseDoc: { responsePayload: { subResponses: { s1: { numericalValue: 42 }, s2: { textResponse: 'My summary.' } } } },
      policySnapshot: basePolicy,
    });
    assert.equal(composite.evaluationType, 'hybrid');
    assert.equal(composite.status, 'pending_manual_review');
    assert.equal(composite.awardedMarks, 2);
    assert.equal(composite.requiresManualReview, true);
    assert.equal(composite.subBreakdown.length, 2);
  });
});
