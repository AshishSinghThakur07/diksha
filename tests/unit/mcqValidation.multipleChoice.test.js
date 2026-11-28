// tests/unit/mcqValidation.multipleChoice.test.js
// Module 27 Sprint 04 — Multiple-Choice MCQ Set Normalization, Duplicate Rejection & Shuffled Alias Validation Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');
const validation = src('services/mcq/mcqValidation.service');

const makeMultiSnapshot = () =>
  contracts.createMcqQuestionSnapshot({
    _id: 'q_mc_01',
    questionType: 'multiple_choice',
    questionText: 'Which metals react vigorously with cold water?',
    options: [
      { optionId: 'opt_1', text: 'Sodium' },
      { optionId: 'opt_2', text: 'Potassium' },
      { optionId: 'opt_3', text: 'Gold' },
      { optionId: 'opt_4', text: 'Copper' },
    ],
    marks: 4,
    negativeMarks: 1,
    partialMarkingAllowed: true,
    answerKey: { correctOptionIds: ['opt_1', 'opt_2'] },
  });

describe('Module 27 Sprint 04 — Multiple-Choice MCQ Validation', () => {
  it('validates multi-option subsets, preserves canonical option ordering, and accepts empty cleared state', () => {
    const snap = makeMultiSnapshot();

    const ordered = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: ['opt_2', 'opt_1'],
    });
    assert.equal(ordered.valid, true);
    assert.deepEqual(ordered.normalizedOptionIds, ['opt_1', 'opt_2']);
    assert.equal(ordered.isAnswered, true);

    const singlePicked = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: ['opt_2'],
    });
    assert.deepEqual(singlePicked.normalizedOptionIds, ['opt_2']);

    const emptyRes = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: [],
    });
    assert.equal(emptyRes.isAnswered, false);
    assert.deepEqual(emptyRes.normalizedOptionIds, []);
  });

  it('rejects duplicate selections, non-existent IDs, type mismatches, and maps shuffled aliases cleanly', () => {
    const snap = makeMultiSnapshot();

    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_1', 'opt_2', 'opt_1'] }),
      /Duplicate option selection/
    );

    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_1', 'opt_99'] }),
      /does not exist/
    );

    assert.throws(
      () => validation.validateSingleChoiceSelection({ snapshot: snap, selectedOptionIds: ['opt_1'] }),
      /Expected a single_choice/
    );

    const aliasMap = {
      d0: 'opt_4',
      d1: 'opt_2',
      d2: 'opt_1',
      d3: 'opt_3',
    };
    const resolved = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: ['d1', 'd2'],
      optionAliasMap: aliasMap,
    });
    assert.deepEqual(resolved.normalizedOptionIds, ['opt_1', 'opt_2']);
  });
});
