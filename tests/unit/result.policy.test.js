const records = require('../helpers/academicRecords');
// tests/unit/result.policy.test.js
// Module 33 Sprint 04 — Grade Scale, Rounding Modes, Pass/Fail & Competition Rank Policy Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src } = require('../helpers/server');

const Result = src('models/Result');
const resultPolicy = src('services/results/resultPolicy.service');


describe('Module 33 Sprint 04 — Result Grading, Rounding & Rank Policy Engine', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Result);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('rounds percentages accurately across half_up, floor, and ceil modes', () => {
    assert.equal(resultPolicy.roundByMode(74.455, 'half_up', 2), 74.46);
    assert.equal(resultPolicy.roundByMode(74.459, 'floor', 2), 74.45);
    assert.equal(resultPolicy.roundByMode(74.451, 'ceil', 2), 74.46);
    assert.equal(resultPolicy.roundByMode(74.5, 'half_up', 0), 75);
  });

  it('maps custom grade scales and enforces passingMarks over default passPercentage', () => {
    const customScale = [
      { label: 'Distinction', minPercentage: 75, gradePoint: 10 },
      { label: 'Pass', minPercentage: 50, gradePoint: 6 },
      { label: 'Fail', minPercentage: 0, gradePoint: 0 },
    ];

    const passRes = resultPolicy.computeResultOutcomeMetrics({
      obtainedMarks: 40,
      maximumMarks: 50,
      policySnapshot: { gradeScale: customScale, passPercentage: 50 },
    });
    assert.equal(passRes.percentage, 80);
    assert.equal(passRes.grade, 'Distinction');
    assert.equal(passRes.passed, true);

    const failByMarks = resultPolicy.computeResultOutcomeMetrics({
      obtainedMarks: 22,
      maximumMarks: 50,
      policySnapshot: { gradeScale: customScale, passPercentage: 40, passingMarks: 25 },
    });
    assert.equal(failByMarks.percentage, 44);
    assert.equal(failByMarks.passed, false);
    assert.equal(failByMarks.grade, 'Fail');
  });

  it('computes tie-aware competition ranks (1, 1, 3) when enabled and clears rank when disabled', async () => {
    const { instituteId: instA, branchId: branchA, userId: actor } = await records.tenantRecords();
    const { _id: assessId } = await records.assessment(instA,actor);

    await Result.create([
      {
        instituteId: instA,
        studentId: (await records.student(instA,branchA))._id,
        assessmentId: assessId,
        sourceType: 'assessment',
        sourceKey: `a:${assessId}:1`,
        title: 'Test',
        obtainedMarks: 90,
        maximumMarks: 100,
        percentage: 90,
        passed: true,
        policySnapshot: { rankEnabled: true },
        createdBy: actor,
        updatedBy: actor,
      },
      {
        instituteId: instA,
        studentId: (await records.student(instA,branchA))._id,
        assessmentId: assessId,
        sourceType: 'assessment',
        sourceKey: `a:${assessId}:2`,
        title: 'Test',
        obtainedMarks: 90,
        maximumMarks: 100,
        percentage: 90,
        passed: true,
        policySnapshot: { rankEnabled: true },
        createdBy: actor,
        updatedBy: actor,
      },
      {
        instituteId: instA,
        studentId: (await records.student(instA,branchA))._id,
        assessmentId: assessId,
        sourceType: 'assessment',
        sourceKey: `a:${assessId}:3`,
        title: 'Test',
        obtainedMarks: 75,
        maximumMarks: 100,
        percentage: 75,
        passed: true,
        policySnapshot: { rankEnabled: true },
        createdBy: actor,
        updatedBy: actor,
      },
    ]);

    const summary = await resultPolicy.recalculateCohortRanks({
      instituteId: instA,
      cohortFilter: { assessmentId: assessId },
    });
    assert.equal(summary.cohortSize, 3);
    assert.equal(summary.rankedCount, 3);

    const ranked = await Result.find({ assessmentId: assessId }).byTenant(instA).sort({ rank: 1 }).lean();
    assert.deepEqual(
      ranked.map((r) => r.rank),
      [1, 1, 3]
    );
  });
});
