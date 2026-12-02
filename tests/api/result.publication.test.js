// tests/api/result.publication.test.js
// Module 33 Sprint 06 — Result Publication, Unpublication, Authorized Corrections & Immutable Audit History Tests.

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
const Batch = src('models/Batch');
const User = src('models/User');
const { loadAccessContext } = src('authorization/accessContext');
const lifecycleSvc = src('services/results/resultLifecycle.service');
const pubSvc = src('services/results/resultPublication.service');
const resultAccess = src('services/results/resultAccess.service');

let w;
let ownerAccess;
let tutorAccess;
let stu1;
let stu2;
let r1;
let r2;

describe('Module 33 Sprint 06 — Publication, Unpublication & Authorized Corrections', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Result, ResultAuditHistory, Student, Tutor, TutorBranchAssignment, Batch, User);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [tRec, s1, s2] = await Promise.all([
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3306',
        firstName: 'Neha',
        lastName: 'Roy',
        email: 'neha3306@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-3306A',
        firstName: 'A',
        lastName: 'Student',
        email: 'a3306@test.local',
        phone: '9876503361',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'ADM-3306B',
        firstName: 'B',
        lastName: 'Student',
        email: 'b3306@test.local',
        phone: '9876503362',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    stu1 = s1;
    stu2 = s2;
    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tRec._id,
      branchId: w.a1._id,
      status: 'active',
      assignedBy: w.ownerA._id,
    });
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Bio Batch',
      batchCode: 'BIO-3306',
      tutors: [{ tutorId: tRec._id }],
      students: [{ studentId: stu1._id }, { studentId: stu2._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    ownerAccess = await loadAccessContext(w.ownerA, w.A._id);
    tutorAccess = await loadAccessContext(w.tutorA1, w.A._id);

    const assessId = (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Result fixture 1', createdBy: w.ownerA._id }))._id;
    r1 = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      assessmentId: assessId,
      studentId: stu1._id,
      sourceType: 'assessment',
      sourceKey: `a:${assessId}:s1`,
      title: 'Genetics Exam',
      obtainedMarks: 70,
      maximumMarks: 100,
      percentage: 70,
      passed: true,
      grade: 'B+',
      policySnapshot: { rankEnabled: true },
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
    r2 = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch._id,
      assessmentId: assessId,
      studentId: stu2._id,
      sourceType: 'assessment',
      sourceKey: `a:${assessId}:s2`,
      title: 'Genetics Exam',
      obtainedMarks: 80,
      maximumMarks: 100,
      percentage: 80,
      passed: true,
      grade: 'A',
      policySnapshot: { rankEnabled: true },
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('requires finalization before publication, enforces publish RBAC separation, and recalculates ranks after authorized correction', async () => {
    // Draft cannot publish directly
    await assert.rejects(
      () => pubSvc.publishResult({ access: ownerAccess, resultId: r1._id }),
      /Invalid result status transition/i
    );

    await lifecycleSvc.finalizeResult({ access: ownerAccess, resultId: r1._id });
    await lifecycleSvc.finalizeResult({ access: ownerAccess, resultId: r2._id });

    // Not published yet -> invisible to students/parents
    assert.equal(resultAccess.isResultVisibleToStudentOrParent(await Result.findById(r1._id).byTenant(w.A._id)), false);

    // Tutor lacks RESULT_PUBLISH
    await assert.rejects(
      () => pubSvc.publishResult({ access: tutorAccess, resultId: r1._id }),
      /permission/i
    );

    // Bulk publish by Owner
    const bulkPub = await pubSvc.bulkTransitionResults({
      access: ownerAccess,
      resultIds: [r1._id, r2._id],
      action: 'publish',
      reason: 'Term release',
    });
    assert.equal(bulkPub.succeededIds.length, 2);

    const publishedR1 = await Result.findById(r1._id).byTenant(w.A._id).lean();
    assert.equal(publishedR1.status, 'published');
    assert.equal(publishedR1.rank, 2);
    assert.equal(resultAccess.isResultVisibleToStudentOrParent(publishedR1), true);

    // Unpublish requires reason >= 5 chars
    await assert.rejects(
      () => pubSvc.unpublishResult({ access: ownerAccess, resultId: r1._id, reason: 'no' }),
      /reason/i
    );

    const unpub = await pubSvc.unpublishResult({
      access: ownerAccess,
      resultId: r1._id,
      reason: 'Re-checking subjective question #4',
    });
    assert.equal(unpub.status, 'finalized');

    // Tutor corrects r1 marks from 70 -> 92 (overtakes r2's 80 -> rank becomes 1!)
    await assert.rejects(
      () => pubSvc.correctResult({ access: tutorAccess, resultId: r1._id, payload: { obtainedMarks: 92, reason: 'ok' } }),
      /reason/i
    );

    const corrected = await pubSvc.correctResult({
      access: tutorAccess,
      resultId: r1._id,
      payload: {
        obtainedMarks: 92,
        teacherFeedback: 'Awarded full marks on diagram question after review',
        reason: 'Approved re-check for question 4 (+22 marks)',
      },
    });
    assert.equal(corrected.status, 'corrected');
    assert.equal(corrected.obtainedMarks, 92);
    assert.equal(corrected.grade, 'A+');
    assert.equal(corrected.rank, 1);
    assert.equal(corrected.correctionCount, 1);

    const updatedR2 = await Result.findById(r2._id).byTenant(w.A._id).lean();
    assert.equal(updatedR2.rank, 2);

    const auditLogs = await ResultAuditHistory.find({ resultId: r1._id })
      .byTenant(w.A._id)
      .sort({ version: 1 })
      .lean();
    const lastAudit = auditLogs[auditLogs.length - 1];
    assert.equal(lastAudit.action, 'corrected');
    assert.equal(lastAudit.previousMetrics.obtainedMarks, 70);
    assert.equal(lastAudit.nextMetrics.obtainedMarks, 92);
    assert.match(lastAudit.reason, /re-check for question 4/i);
  });
});
