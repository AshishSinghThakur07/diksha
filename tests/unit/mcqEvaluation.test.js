// tests/unit/mcqEvaluation.test.js
// Module 27 Sprint 07 — Authoritative Server-Side MCQ Evaluation Matrix & Deterministic Randomization Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');
const randomization = src('services/mcq/mcqRandomization.service');
const evaluation = src('services/mcq/objectiveEvaluation.service');

const qSingle = contracts.createMcqQuestionSnapshot({
  _id: 'q1',
  questionType: 'single_choice',
  questionText: 'SI unit of force?',
  options: [
    { optionId: 'a', text: 'Joule' },
    { optionId: 'b', text: 'Newton' },
    { optionId: 'c', text: 'Watt' },
  ],
  marks: 4,
  negativeMarks: 1,
  answerKey: { correctOptionIds: ['b'] },
  explanation: '1 N = 1 kg*m/s^2',
});

const qMultiPartial = contracts.createMcqQuestionSnapshot({
  _id: 'q2',
  questionType: 'multiple_choice',
  questionText: 'Select noble gases.',
  options: [
    { optionId: 'a', text: 'Helium' },
    { optionId: 'b', text: 'Neon' },
    { optionId: 'c', text: 'Argon' },
    { optionId: 'd', text: 'Nitrogen' },
  ],
  marks: 6,
  negativeMarks: 2,
  partialMarkingAllowed: true,
  answerKey: { correctOptionIds: ['a', 'b', 'c'] },
  explanation: 'He, Ne, Ar belong to Group 18.',
});

const qTrueFalse = contracts.createMcqQuestionSnapshot({
  _id: 'q3',
  questionType: 'true_false',
  questionText: 'Zero is an integer.',
  options: [
    { optionId: 'opt_true', text: 'True' },
    { optionId: 'opt_false', text: 'False' },
  ],
  marks: 2,
  negativeMarks: 0.5,
  answerKey: { correctOptionIds: ['opt_true'] },
});

describe('Module 27 Sprint 07 — Objective Evaluation Policies & Deterministic Randomization', () => {
  it('scores single_choice and true_false across exact, wrong, unanswered, and unanswered-penalty modes', () => {
    const ok = evaluation.evaluateSingleMcqResponse({ snapshot: qSingle, selectedOptionIds: ['b'] });
    assert.equal(ok.evaluationStatus, 'correct');
    assert.equal(ok.awardedMarks, 4);
    assert.equal(ok.correctOptionIds, undefined);

    const wrong = evaluation.evaluateSingleMcqResponse({ snapshot: qSingle, selectedOptionIds: ['a'], includeAnswerKey: true });
    assert.equal(wrong.evaluationStatus, 'incorrect');
    assert.equal(wrong.awardedMarks, -1);
    assert.deepEqual(wrong.correctOptionIds, ['b']);
    assert.match(wrong.explanation, /kg/);

    const blankZero = evaluation.evaluateSingleMcqResponse({ snapshot: qSingle, selectedOptionIds: [] });
    assert.equal(blankZero.evaluationStatus, 'unanswered');
    assert.equal(blankZero.awardedMarks, 0);

    const blankPenalty = evaluation.evaluateSingleMcqResponse({
      snapshot: qTrueFalse,
      selectedOptionIds: [],
      policyOverride: { unansweredPolicy: 'deduct_negative' },
    });
    assert.equal(blankPenalty.evaluationStatus, 'unanswered');
    assert.equal(blankPenalty.awardedMarks, -0.5);
  });

  it('scores multiple_choice under all_or_nothing, partial_proportional, and partial_net policies cleanly', () => {
    // Exact 3/3 -> full 6
    const exact = evaluation.evaluateSingleMcqResponse({
      snapshot: qMultiPartial,
      selectedOptionIds: ['c', 'a', 'b'],
    });
    assert.equal(exact.evaluationStatus, 'correct');
    assert.equal(exact.awardedMarks, 6);

    // Partial proportional: 2/3 correct, 0 wrong -> +4
    const twoOfThree = evaluation.evaluateSingleMcqResponse({
      snapshot: qMultiPartial,
      selectedOptionIds: ['a', 'c'],
      policyOverride: { partialMarkingMode: 'partial_proportional' },
    });
    assert.equal(twoOfThree.evaluationStatus, 'partial');
    assert.equal(twoOfThree.awardedMarks, 4);

    // Partial proportional: 2 correct + 1 wrong -> negative marks -2
    const mixedProportional = evaluation.evaluateSingleMcqResponse({
      snapshot: qMultiPartial,
      selectedOptionIds: ['a', 'c', 'd'],
      policyOverride: { partialMarkingMode: 'partial_proportional' },
    });
    assert.equal(mixedProportional.evaluationStatus, 'incorrect');
    assert.equal(mixedProportional.awardedMarks, -2);

    // Partial net: 2*(6/3) - 1*(2) = 4 - 2 = +2
    const mixedNet = evaluation.evaluateSingleMcqResponse({
      snapshot: qMultiPartial,
      selectedOptionIds: ['a', 'c', 'd'],
      policyOverride: { partialMarkingMode: 'partial_net' },
    });
    assert.equal(mixedNet.evaluationStatus, 'partial');
    assert.equal(mixedNet.awardedMarks, 2);

    // All-or-nothing rejects partial credit
    const allOrNothing = evaluation.evaluateSingleMcqResponse({
      snapshot: qMultiPartial,
      selectedOptionIds: ['a'],
      policyOverride: { partialMarkingMode: 'all_or_nothing' },
    });
    assert.equal(allOrNothing.evaluationStatus, 'incorrect');
    assert.equal(allOrNothing.awardedMarks, -2);
  });

  it('randomizes deterministically by seed, masks optionIds cleanly, and evaluates batches via alias maps', () => {
    const run1 = randomization.buildRandomizedDeliverySet({
      snapshots: [qSingle, qMultiPartial, qTrueFalse],
      seed: 'student-attempt-99',
      shuffleQuestions: true,
      shuffleOptions: true,
      maskOptionIds: true,
    });
    const run2 = randomization.buildRandomizedDeliverySet({
      snapshots: [qSingle, qMultiPartial, qTrueFalse],
      seed: 'student-attempt-99',
      shuffleQuestions: true,
      shuffleOptions: true,
      maskOptionIds: true,
    });

    assert.deepEqual(
      run1.questions.map((q) => q.questionId),
      run2.questions.map((q) => q.questionId)
    );
    assert.deepEqual(
      run1.questions.map((q) => q.options),
      run2.questions.map((q) => q.options)
    );

    // Confirm delivery strips secrets & masks option IDs
    for (const dq of run1.questions) {
      assert.equal(dq.answerKey, undefined);
      assert.equal(dq.explanation, undefined);
      assert.ok(dq.options.every((o) => o.optionId.startsWith('opt_d_')));
    }

    // Reverse lookup via optionAliasByQuestionId accurately grades randomized responses!
    const findExposedId = (questionId, canonicalOptId) => {
      const aliasMap = run1.optionAliasByQuestionId[questionId];
      for (const [dispId, canon] of aliasMap.entries()) {
        if (canon === canonicalOptId) return dispId;
      }
      return null;
    };

    const batchRes = evaluation.evaluateMcqBatch({
      snapshots: [qSingle, qMultiPartial, qTrueFalse],
      optionAliasByQuestionId: run1.optionAliasByQuestionId,
      responsesByQuestionId: {
        q1: [findExposedId('q1', 'b')],
        q2: [findExposedId('q2', 'a'), findExposedId('q2', 'b')],
        q3: [findExposedId('q3', 'opt_false')],
      },
    });

    // q1: +4, q2: +4 (2/3 of 6), q3: -0.5 => total 7.5 / 12 = 62.5%
    assert.equal(batchRes.summary.totalMarksObtained, 7.5);
    assert.equal(batchRes.summary.totalMaxMarks, 12);
    assert.equal(batchRes.summary.percentage, 62.5);
    assert.equal(batchRes.summary.correctCount, 1);
    assert.equal(batchRes.summary.partialCount, 1);
    assert.equal(batchRes.summary.incorrectCount, 1);
  });
});
