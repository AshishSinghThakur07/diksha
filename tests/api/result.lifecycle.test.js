// tests/api/result.lifecycle.test.js
// Module 33 Sprint 05 — Result Lifecycle State Machine, Provisional Blocking, Finalization & Archival Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const lifecycleSvc = src('services/results/resultLifecycle.service');

let w;
let ownerAccess;
let stuDoc;
let completeDraft;
let provisionalDraft;

describe('Module 33 Sprint 05 — Result Lifecycle & Finalization Guards', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Result, ResultAuditHistory, Student, Tutor, TutorBranchAssignment, User);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
    ownerAccess = await loadAccessContext(w.ownerA, w.A._id);

    stuDoc = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-3305',
      firstName: 'Dev',
      lastName: 'Patel',
      email: 'dev3305@test.local',
      phone: '9876503305',
      status: 'active',
      createdBy: w.ownerA._id,
    });

    const assessId = (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Result fixture 1', createdBy: w.ownerA._id }))._id;
    completeDraft = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessId,
      studentId: stuDoc._id,
      sourceType: 'assessment',
      sourceKey: `assess:${assessId}:complete`,
      title: 'Chemistry Test',
      obtainedMarks: 45,
      maximumMarks: 50,
      percentage: 90,
      passed: true,
      grade: 'A+',
      isProvisional: false,
      completionState: 'complete',
      policySnapshot: { rankEnabled: true },
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });

    provisionalDraft = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: assessId,
      studentId: stuDoc._id,
      sourceType: 'assessment',
      sourceKey: `assess:${assessId}:prov`,
      title: 'Chemistry Provisional Test',
      obtainedMarks: 15,
      maximumMarks: 50,
      percentage: 30,
      passed: false,
      grade: 'F',
      isProvisional: true,
      completionState: 'pending_evaluation',
      missingEvaluationCount: 1,
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('enforces draft -> pending_review <-> draft -> finalized -> archived and blocks invalid transitions', async () => {
    const rev = await lifecycleSvc.submitForReview({
      access: ownerAccess,
      resultId: completeDraft._id,
      reason: 'Ready for faculty check',
    });
    assert.equal(rev.status, 'pending_review');
    assert.equal(rev.currentVersion, 2);

    const back = await lifecycleSvc.returnToDraft({
      access: ownerAccess,
      resultId: completeDraft._id,
      reason: 'Checking grace marks',
    });
    assert.equal(back.status, 'draft');

    const fin = await lifecycleSvc.finalizeResult({
      access: ownerAccess,
      resultId: completeDraft._id,
      reason: 'All marks verified',
    });
    assert.equal(fin.status, 'finalized');
    assert.ok(fin.finalizedAt);
    assert.equal(fin.rank, 1);

    const arch = await lifecycleSvc.archiveResult({
      access: ownerAccess,
      resultId: completeDraft._id,
      reason: 'Academic year archived',
    });
    assert.equal(arch.status, 'archived');

    await assert.rejects(
      () => lifecycleSvc.finalizeResult({ access: ownerAccess, resultId: completeDraft._id }),
      /Invalid result status transition/i
    );

    const logs = await ResultAuditHistory.find({ resultId: completeDraft._id })
      .byTenant(w.A._id)
      .sort({ version: 1 })
      .lean();
    assert.deepEqual(
      logs.map((l) => l.action),
      ['submitted_for_review', 'returned_to_draft', 'finalized', 'archived']
    );
  });

  it('strictly blocks finalizing provisional or pending-evaluation results', async () => {
    await assert.rejects(
      () => lifecycleSvc.finalizeResult({ access: ownerAccess, resultId: provisionalDraft._id }),
      /Provisional or incomplete results/i
    );
  });
});
