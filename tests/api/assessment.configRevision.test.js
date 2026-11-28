// tests/api/assessment.configRevision.test.js
// Module 29 Sprint 06 — Marks/Negative Marking Recalculation, Duration/Policy Validation & Versioned Revisions.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
const Question = src('models/Question');
const Subject = src('models/Subject');

let http;
let w;
let subjectMath;
let batchA1;

describe('Module 29 Sprint 06 — Marks, Negative Policies, Validation & Snapshot Revisions', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, AssessmentQuestion, Batch, Question, Subject);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectMath, batchA1] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MATH', createdBy: w.ownerA._id }),
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        name: 'Maths Batch',
        batchCode: 'MATH-1',
        createdBy: w.ownerA._id,
      }),
    ]);
  });

  it('recalculates custom negative marking ratios, validates configuration rules, and clones immutable snapshots into draft revisions', async () => {
    const q1 = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectMath._id),
        questionType: 'single_choice',
        questionText: 'Integral of cos(x)?',
        options: [{ optionId: 'o1', text: 'sin(x)' }, { optionId: 'o2', text: '-sin(x)' }],
        answerKey: { correctOptionIds: ['o1'] },
        marks: 4,
        negativeMarks: 1,
        status: 'published',
      },
    })).body.data.question;

    const q2 = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectMath._id),
        questionType: 'descriptive',
        questionText: 'Prove Mean Value Theorem.',
        marks: 6,
        status: 'published',
      },
    })).body.data.question;

    const asm = (await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectMath._id),
        batchIds: [String(batchA1._id)],
        title: 'Calculus Evaluation Exam',
        durationMinutes: 60,
        lateStartGraceMinutes: 60, // Invalid (>= durationMinutes)
        passingMarks: 5,
      },
    })).body.data.assessment;

    // Empty assessment & excessive grace check
    const emptyVal = await http.post(`/api/assessments/${asm._id}/validate-config`, { as: w.ownerA });
    assert.equal(emptyVal.status, 200);
    assert.equal(emptyVal.body.data.valid, false);
    assert.ok(emptyVal.body.data.issues.some((i) => /at least 1 question/i.test(i)));
    assert.ok(emptyVal.body.data.issues.some((i) => /grace period/i.test(i)));

    // Add both questions -> total 10 marks
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: q1._id }, { questionId: q2._id }] },
    });

    // Apply custom negative ratio 0.25 -> q1: 1, q2: 1.5, plus fix graceMinutes
    await http.patch(`/api/assessments/${asm._id}`, {
      as: w.ownerA,
      body: { negativeMarkingPolicy: 'custom_ratio', customNegativeRatio: 0.25, lateStartGraceMinutes: 10 },
    });

    const okVal = await http.post(`/api/assessments/${asm._id}/validate-config`, { as: w.ownerA });
    assert.equal(okVal.status, 200);
    assert.equal(okVal.body.data.valid, true, JSON.stringify(okVal.body));
    assert.equal(okVal.body.data.summary.computedTotalMarks, 10);
    assert.equal(okVal.body.data.summary.totalNegativeMarks, 2.5);
    assert.equal(okVal.body.data.summary.evaluationBreakdown.auto, 1);
    assert.equal(okVal.body.data.summary.evaluationBreakdown.manual, 1);

    // Lock snapshot as published directly to verify immutability + revision fork
    await Assessment.updateOne(
      { _id: asm._id },
      { $set: { status: 'published', snapshotLocked: true, publishedAt: new Date() } }
    ).byTenant(w.A._id);

    const lockedAdd = await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: q1._id }] },
    });
    assert.equal(lockedAdd.status, 409);
    assert.equal(lockedAdd.body.code, 'SNAPSHOT_IMMUTABLE');

    // Create draft revision v2 cleanly cloning frozen snapshots & answer keys
    const revRes = await http.post(`/api/assessments/${asm._id}/revision`, {
      as: w.ownerA,
      body: { title: 'Calculus Exam Rev 2' },
    });
    assert.equal(revRes.status, 201);
    assert.equal(revRes.body.data.assessment.assessmentVersion, 2);
    assert.equal(revRes.body.data.assessment.status, 'draft');
    assert.equal(revRes.body.data.assessment.parentAssessmentId, asm._id);
    assert.equal(revRes.body.data.questions.length, 2);
    assert.deepEqual(revRes.body.data.questions[0].snapshotAnswerKey.correctOptionIds, ['o1']);
  });
});
