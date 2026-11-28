// tests/unit/assessment.client-presentation.test.js
// Module 29 Sprint 08 — Client Assessment Zod Validation, Form Transformers & Presentation Unit Tests.

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const CLIENT = path.resolve(__dirname, '../../client/src');
let pres;

describe('Module 29 Sprint 08 — Assessment Builder Client Validation & Helpers', () => {
  before(async () => {
    pres = await import(pathToFileURL(path.join(CLIENT, 'utils/assessmentPresentation.js')).href);
  });

  it('validates assessment schema bounds (grace < duration, end > start) and builds server payloads cleanly', () => {
    const valid = {
      ...pres.buildAssessmentDefaults(null),
      title: 'Thermodynamics Unit Test',
      assessmentType: 'unit_test',
      durationMinutes: 60,
      lateStartGraceMinutes: 10,
      chaptersInput: '1, 3, 3, 999',
      topicsInput: 'Heat, Entropy, heat',
      batchIds: ['65f000000000000000000001'],
      startsAt: '2026-12-01T10:00',
      endsAt: '2026-12-01T12:00',
    };

    const parsed = pres.assessmentFormSchema.safeParse(valid);
    assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
    const payload = pres.buildAssessmentPayload(parsed.data);
    assert.deepEqual(payload.chapterNumbers, [1, 3, 999]);
    assert.deepEqual(payload.topics, ['Heat', 'Entropy', 'heat']);
    assert.equal(payload.batchIds.length, 1);

    // Reject lateStartGraceMinutes >= durationMinutes
    const badGrace = { ...valid, lateStartGraceMinutes: 60 };
    assert.equal(pres.assessmentFormSchema.safeParse(badGrace).success, false);

    // Reject endsAt <= startsAt
    const badWindow = { ...valid, startsAt: '2026-12-01T12:00', endsAt: '2026-12-01T10:00' };
    assert.equal(pres.assessmentFormSchema.safeParse(badWindow).success, false);
  });

  it('hydrates edit defaults cleanly from server assessment document', () => {
    const serverAsm = {
      _id: 'a1',
      title: 'Organic Mock',
      assessmentType: 'mock_exam',
      chapterNumbers: [5, 6],
      topics: ['Alkanes'],
      batchIds: ['b1'],
      durationMinutes: 90,
      passingMarks: 35,
      negativeMarkingPolicy: 'custom_ratio',
      customNegativeRatio: 0.33,
      shuffleQuestions: true,
    };

    const defaults = pres.buildAssessmentDefaults(serverAsm);
    assert.equal(defaults.title, 'Organic Mock');
    assert.equal(defaults.chaptersInput, '5, 6');
    assert.equal(defaults.topicsInput, 'Alkanes');
    assert.equal(defaults.shuffleQuestions, true);
  });
});
