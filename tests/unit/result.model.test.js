const records = require('../helpers/academicRecords');
// tests/unit/result.model.test.js
// Module 33 Sprint 02 — Result & ResultAuditHistory Models, Indexes, Immutability & Tenant Scope Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src } = require('../helpers/server');

const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const { RESULT_SOURCE_TYPES, RESULT_STATUSES, DEFAULT_GRADE_SCALE } = Result;
const { RESULT_AUDIT_ACTIONS } = ResultAuditHistory;


describe('Module 33 Sprint 02 — Result & ResultAuditHistory Models', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Result, ResultAuditHistory);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope plugin and unique (instituteId, sourceKey) deduplication', async () => {
    const { instituteId: instA, branchId: branchA, userId: actor } = await records.tenantRecords();
    const { instituteId: instB, branchId: branchB, userId: actorB } = await records.tenantRecords();
    const { _id: stuB } = await records.student(instB,branchB);
    const { _id: stuA } = await records.student(instA,branchA);

    await assert.rejects(() => Result.find({}), /TenantScopeError/i);

    const created = await Result.create({
      instituteId: instA,
      studentId: stuA,
      sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
      sourceKey: `assessment:att1:${stuA}`,
      title: 'Midterm Physics',
      obtainedMarks: 84,
      maximumMarks: 100,
      percentage: 84,
      passed: true,
      grade: 'A',
      gradePoint: 9,
      createdBy: actor,
      updatedBy: actor,
    });
    assert.equal(created.status, RESULT_STATUSES.DRAFT);
    assert.equal(created.policySnapshot.gradeScale.length, DEFAULT_GRADE_SCALE.length);

    // Same sourceKey in same institute rejected by unique index
    await assert.rejects(
      () =>
        Result.create({
          instituteId: instA,
          studentId: stuA,
          sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
          sourceKey: `assessment:att1:${stuA}`,
          title: 'Duplicate Result',
          obtainedMarks: 50,
          maximumMarks: 100,
          createdBy: actor,
          updatedBy: actor,
        }),
      /duplicate key/i
    );

    // Same sourceKey allowed in separate institute
    const instBRes = await Result.create({
      instituteId: instB,
      studentId: stuB,
      sourceType: RESULT_SOURCE_TYPES.ASSESSMENT,
      sourceKey: `assessment:att1:${stuA}`,
      title: 'Inst B Result',
      obtainedMarks: 70,
      maximumMarks: 100,
      createdBy: actorB,
      updatedBy: actorB,
    });
    assert.ok(instBRes._id);
  });

  it('enforces strict append-only immutability on ResultAuditHistory', async () => {
    const { instituteId: instA, branchId: branchA, userId: actor } = await records.tenantRecords();
    const { _id: stuA } = await records.student(instA,branchA);
    const { _id: resId } = await Result.create({ instituteId:instA, studentId:stuA, sourceType:'assessment',sourceKey:'audit-test',title:'Test',obtainedMarks:1,maximumMarks:1,createdBy:actor,updatedBy:actor });

    const audit = await ResultAuditHistory.create({
      instituteId: instA,
      resultId: resId,
      studentId: stuA,
      version: 1,
      action: RESULT_AUDIT_ACTIONS.GENERATED,
      previousStatus: null,
      nextStatus: RESULT_STATUSES.DRAFT,
      nextMetrics: { obtainedMarks: 40, maximumMarks: 50, percentage: 80, passed: true, grade: 'A' },
      reason: 'Initial consolidation',
      actorId: actor,
      actorRole: 'INSTITUTE_ADMIN',
      actorName: 'Principal',
    });
    assert.ok(audit._id);

    await assert.rejects(
      () => ResultAuditHistory.updateOne({ _id: audit._id }, { $set: { reason: 'tampered' } }).byTenant(instA),
      /immutable/i
    );
    await assert.rejects(
      () => ResultAuditHistory.deleteOne({ _id: audit._id }).byTenant(instA),
      /immutable/i
    );
  });
});
