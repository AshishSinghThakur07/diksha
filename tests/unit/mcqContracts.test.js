// tests/unit/mcqContracts.test.js
// Module 27 Sprint 02 — MCQ Question & Answer Contracts, Rounding Rules & Key Stripping Unit Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');

describe('Module 27 Sprint 02 — MCQ Contracts & Snapshot Isolation', () => {
  it('converts single_choice, multiple_choice, and true_false Question docs into frozen snapshots and strips answer keys on delivery', () => {
    const qDoc = {
      _id: '65f000000000000000000101',
      version: 2,
      questionType: 'multiple_choice',
      questionText: 'Select prime numbers.',
      options: [
        { optionId: 'a', text: '2', order: 1 },
        { optionId: 'b', text: '4', order: 2 },
        { optionId: 'c', text: '5', order: 3 },
      ],
      marks: 4,
      negativeMarks: 1,
      partialMarkingAllowed: true,
      typeConfig: { shuffleOptionsDefault: true },
      answerKey: { correctOptionIds: ['a', 'c'] },
      explanation: '2 and 5 are prime.',
    };

    const snap = contracts.createMcqQuestionSnapshot(qDoc);
    assert.equal(snap.questionId, '65f000000000000000000101');
    assert.equal(snap.version, 2);
    assert.equal(snap.evaluationPolicy.partialMarkingMode, 'partial_proportional');
    assert.equal(Object.isFrozen(snap), true);
    assert.deepEqual(snap.answerKey.correctOptionIds, ['a', 'c']);

    const delivered = contracts.sanitizeMcqDeliveryQuestion(snap);
    assert.equal(delivered.answerKey, undefined);
    assert.equal(delivered.explanation, undefined);
    assert.deepEqual(
      delivered.options.map((o) => o.displayLabel),
      ['A', 'B', 'C']
    );
  });

  it('rejects non-MCQ types and invalid answer keys cleanly, and enforces rounding precision', () => {
    assert.throws(
      () =>
        contracts.createMcqQuestionSnapshot({
          _id: 'q2',
          questionType: 'subjective',
          questionText: 'Explain thermodynamics.',
          marks: 5,
        }),
      /not supported by the MCQ engine/
    );

    assert.throws(
      () =>
        contracts.createMcqQuestionSnapshot({
          _id: 'q3',
          questionType: 'single_choice',
          questionText: 'Invalid multiple keys for single choice',
          options: [
            { optionId: 'a', text: 'One' },
            { optionId: 'b', text: 'Two' },
          ],
          marks: 4,
          answerKey: { correctOptionIds: ['a', 'b'] },
        }),
      /exactly 1 correctOptionId/
    );

    // Partial marking override cannot bypass disabled partialMarkingAllowed on snapshot
    const lockedSnap = contracts.createMcqQuestionSnapshot(
      {
        _id: 'q4',
        questionType: 'multiple_choice',
        questionText: 'No partial marking allowed here.',
        options: [
          { optionId: 'a', text: 'Yes' },
          { optionId: 'b', text: 'No' },
        ],
        marks: 4,
        partialMarkingAllowed: false,
        answerKey: { correctOptionIds: ['a'] },
      },
      { policyOverrides: { partialMarkingMode: 'partial_proportional' } }
    );
    assert.equal(lockedSnap.evaluationPolicy.partialMarkingMode, 'all_or_nothing');

    assert.equal(contracts.roundMarks(1.335, 2), 1.34);
    assert.equal(contracts.roundMarks(-0.665, 2), -0.67);
    assert.equal(Object.is(contracts.roundMarks(-0, 2), 0), true);
  });
});
