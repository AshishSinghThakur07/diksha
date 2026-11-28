// tests/unit/mcqValidation.trueFalse.test.js
// Module 27 Sprint 05 — True/False MCQ Validation, Two-Option Guard & Shuffled Alias Mapping Unit Tests.

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const contracts = src('services/mcq/mcqContracts');
const validation = src('services/mcq/mcqValidation.service');

const makeTrueFalseSnapshot = () =>
  contracts.createMcqQuestionSnapshot({
    _id: 'q_tf_01',
    questionType: 'true_false',
    questionText: 'Light travels faster in vacuum than in glass.',
    options: [
      { optionId: 'opt_true', text: 'True' },
      { optionId: 'opt_false', text: 'False' },
    ],
    marks: 2,
    negativeMarks: 0.5,
    answerKey: { correctOptionIds: ['opt_true'] },
  });

describe('Module 27 Sprint 05 — True/False MCQ Validation', () => {
  it('accepts true/false selection, cleared state, and rejects duplicates or double selections', () => {
    const snap = makeTrueFalseSnapshot();

    const trueRes = validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_true'] });
    assert.equal(trueRes.valid, true);
    assert.deepEqual(trueRes.normalizedOptionIds, ['opt_true']);
    assert.equal(trueRes.isAnswered, true);

    const cleared = validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: [] });
    assert.equal(cleared.isAnswered, false);

    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_true', 'opt_false'] }),
      /at most 1 selected option/
    );
    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_true', 'opt_true'] }),
      /Duplicate option selection/
    );
    assert.throws(
      () => validation.validateMcqSelection({ snapshot: snap, selectedOptionIds: ['opt_maybe'] }),
      /does not exist/
    );
  });

  it('rejects snapshots with invalid option counts and resolves randomized true/false display IDs', () => {
    const snap = makeTrueFalseSnapshot();

    assert.throws(
      () =>
        validation.validateTrueFalseSelection({
          snapshot: { ...snap, options: [{ optionId: 'only_one', text: 'True' }] },
          selectedOptionIds: ['only_one'],
        }),
      /exactly 2 options/
    );

    const aliasMap = new Map([
      ['rand_0', 'opt_false'],
      ['rand_1', 'opt_true'],
    ]);
    const res = validation.validateMcqSelection({
      snapshot: snap,
      selectedOptionIds: ['rand_1'],
      optionAliasMap: aliasMap,
    });
    assert.deepEqual(res.normalizedOptionIds, ['opt_true']);
  });
});
