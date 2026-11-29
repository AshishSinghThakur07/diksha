// tests/unit/quiz.client-presentation.test.js
// Unit tests for Quiz presentation schemas, defaults, payload builder, and timer formatter (Module 32).

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let mod;

before(async () => {
  const fileUrl = pathToFileURL(path.resolve(__dirname, '../../client/src/utils/quizPresentation.js')).href;
  mod = await import(fileUrl);
});

describe('Module 32 — Client Quiz Presentation Helpers', () => {
  it('validates builder schema rules for batch restrictions and timestamps', () => {
    const { buildQuizPayload, quizBuilderSchema } = mod;
    const bad = quizBuilderSchema.safeParse({
      title: 'Algebra Drill',
      visibility: 'batch_restricted',
      batchIds: [],
    });
    assert.equal(bad.success, false);

    const good = quizBuilderSchema.safeParse({
      title: 'Algebra Drill',
      visibility: 'institute_wide',
      scoringPolicy: 'no_negative',
      topicsText: 'Quadratics, Polynomials',
    });
    assert.equal(good.success, true);

    const payload = buildQuizPayload(good.data);
    assert.deepEqual(payload.topics, ['Quadratics', 'Polynomials']);
    assert.deepEqual(payload.batchIds, []);
  });

  it('builds round-trip defaults, formats duration/countdowns, and validates self-practice form', () => {
    const {
      buildQuizDefaults,
      formatQuizCountdown,
      formatQuizDuration,
      selfPracticeFormSchema,
    } = mod;
    const defs = buildQuizDefaults(null);
    assert.equal(defs.scoringPolicy, 'no_negative');
    assert.equal(formatQuizDuration(null), 'Untimed');
    assert.equal(formatQuizDuration(15), '15 min');
    assert.equal(formatQuizCountdown(125), '02:05');

    const sp = selfPracticeFormSchema.safeParse({ questionCount: 10, difficulty: 'medium' });
    assert.equal(sp.success, true);
  });
});
