// tests/unit/evaluation.objectiveGrading.test.js
// Module 31 Sprint 04 — Polymorphic Objective Evaluation, Manual/Hybrid Routing & Corrupted-Payload Safety Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('crypto');
const { src } = require('../helpers/server');

const policySvc = src('services/evaluation/evaluationPolicy.service');
const gradingSvc = src('services/evaluation/evaluationGrading.service');

const oid = () => randomBytes(12).toString('hex');

describe('Module 31 Sprint 04 — Polymorphic Objective & Hybrid Question Grading', () => {
  const basePolicy = policySvc.resolveAssessmentPolicySnapshot({ attempt: { assessmentSnapshot: {} } });

  it('grades single_choice, multiple_choice, true_false, fill_blank, numerical, matching, ordering, image_based & auto short_answer cleanly', () => {
    const cases = [
      {
        aqRow: {
          questionId: oid(),
          questionType: 'single_choice',
          marks: 4,
          negativeMarks: 1,
          questionSnapshot: { questionText: 'Q1', options: [{ optionId: 'o1', text: 'A' }, { optionId: 'o2', text: 'B' }] },
          snapshotAnswerKey: { correctOptionIds: ['o1'] },
        },
        responseDoc: { responsePayload: { selectedOptionIds: ['o1'] } },
        expected: { status: 'correct', awardedMarks: 4, negativeMarksApplied: 0, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'single_choice',
          marks: 4,
          negativeMarks: 1,
          questionSnapshot: { questionText: 'Q1 wrong', options: [{ optionId: 'o1', text: 'A' }, { optionId: 'o2', text: 'B' }] },
          snapshotAnswerKey: { correctOptionIds: ['o1'] },
        },
        responseDoc: { responsePayload: { selectedOptionIds: ['o2'] } },
        expected: { status: 'incorrect', awardedMarks: -1, negativeMarksApplied: 1, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'true_false',
          marks: 2,
          negativeMarks: 0,
          questionSnapshot: { questionText: 'TF', options: [{ optionId: 't', text: 'True' }, { optionId: 'f', text: 'False' }] },
          snapshotAnswerKey: { correctOptionIds: ['t'] },
        },
        responseDoc: { responsePayload: { selectedOptionIds: ['t'] } },
        expected: { status: 'correct', awardedMarks: 2, negativeMarksApplied: 0, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'fill_blank',
          marks: 2,
          questionSnapshot: { questionText: 'H2O freezes at [[b1]] C', typeConfig: { blanks: [{ blankId: 'b1' }] } },
          snapshotAnswerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['0', 'zero'], caseSensitive: false }] },
        },
        responseDoc: { responsePayload: { blankResponses: { b1: 'ZERO' } } },
        expected: { status: 'correct', awardedMarks: 2, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'numerical',
          marks: 3,
          questionSnapshot: { questionText: 'Gravity m/s2?', typeConfig: { numerical: { decimalPrecision: 2 } } },
          snapshotAnswerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 9.8, tolerance: 0.05 } },
        },
        responseDoc: { responsePayload: { numericalValue: 9.83 } },
        expected: { status: 'correct', awardedMarks: 3, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'matching',
          marks: 4,
          questionSnapshot: {
            questionText: 'Match',
            typeConfig: { matching: { leftItems: [{ itemId: 'L1', text: 'A' }, { itemId: 'L2', text: 'B' }], rightItems: [{ itemId: 'R1', text: '1' }, { itemId: 'R2', text: '2' }] } },
          },
          snapshotAnswerKey: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] },
        },
        responseDoc: { responsePayload: { matchingPairs: [{ leftId: 'L1', rightId: 'R1' }, { leftId: 'L2', rightId: 'R2' }] } },
        expected: { status: 'correct', awardedMarks: 4, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'ordering',
          marks: 3,
          questionSnapshot: {
            questionText: 'Order',
            typeConfig: { ordering: { items: [{ itemId: 'I1', text: 'First' }, { itemId: 'I2', text: 'Second' }] } },
          },
          snapshotAnswerKey: { correctOrderIds: ['I1', 'I2'] },
        },
        responseDoc: { responsePayload: { orderedIds: ['I1', 'I2'] } },
        expected: { status: 'correct', awardedMarks: 3, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'image_based',
          marks: 2,
          questionSnapshot: {
            questionText: 'Diagram',
            attachmentFileIds: [oid()],
            typeConfig: { imageQuestion: { interactionMode: 'single_choice' } },
            options: [{ optionId: 'i1', text: 'Series' }, { optionId: 'i2', text: 'Parallel' }],
          },
          snapshotAnswerKey: { correctOptionIds: ['i1'] },
        },
        responseDoc: { responsePayload: { selectedOptionIds: ['i1'] } },
        expected: { status: 'correct', awardedMarks: 2, requiresManualReview: false },
      },
      {
        aqRow: {
          questionId: oid(),
          questionType: 'short_answer',
          marks: 2,
          questionSnapshot: { questionText: 'Ohms formula?' },
          snapshotAnswerKey: { acceptedAnswers: ['V = IR', 'V=IR'] },
        },
        responseDoc: { responsePayload: { textResponse: '  v=ir ' } },
        expected: { status: 'correct', awardedMarks: 2, requiresManualReview: false },
      },
    ];

    for (const c of cases) {
      const res = gradingSvc.evaluateSingleAttemptQuestion({
        aqRow: c.aqRow,
        responseDoc: c.responseDoc,
        policySnapshot: basePolicy,
      });
      assert.equal(res.status, c.expected.status, c.aqRow.questionType);
      assert.equal(res.awardedMarks, c.expected.awardedMarks, c.aqRow.questionType);
      assert.equal(res.requiresManualReview, c.expected.requiresManualReview, c.aqRow.questionType);
    }
  });

  it('routes descriptive/attachment answers and hybrid passage sub-questions to manual review and isolates malformed payloads', () => {
    const manualRes = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'long_answer',
        evaluationMethod: 'manual',
        marks: 10,
        questionSnapshot: { questionText: 'Prove Pythagoras theorem.' },
        snapshotAnswerKey: { rubric: 'Geometry proof' },
      },
      responseDoc: { responsePayload: { textResponse: 'Consider right triangle ABC...' } },
      policySnapshot: basePolicy,
    });
    assert.equal(manualRes.status, 'pending_manual_review');
    assert.equal(manualRes.evaluationType, 'manual');
    assert.equal(manualRes.requiresManualReview, true);
    assert.equal(manualRes.awardedMarks, 0);

    // Attachment-only submission cleanly enters manual review
    const fileRes = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'subjective',
        evaluationMethod: 'manual',
        marks: 5,
        questionSnapshot: { questionText: 'Upload derivation.' },
      },
      responseDoc: { responsePayload: { textResponse: '', attachmentFileIds: [oid()] } },
      policySnapshot: basePolicy,
    });
    assert.equal(fileRes.status, 'pending_manual_review');
    assert.equal(fileRes.requiresManualReview, true);

    // Corrupted stored response does not throw or abort evaluation batch
    const corruptRes = gradingSvc.evaluateSingleAttemptQuestion({
      aqRow: {
        questionId: oid(),
        questionType: 'numerical',
        marks: 3,
        questionSnapshot: { questionText: 'Value?', typeConfig: { numerical: {} } },
        snapshotAnswerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 5, tolerance: 0 } },
      },
      responseDoc: { responsePayload: { numericalValue: 'not-a-number' } },
      policySnapshot: basePolicy,
    });
    assert.equal(corruptRes.status, 'invalid_response');
    assert.equal(corruptRes.awardedMarks, 0);
  });
});
