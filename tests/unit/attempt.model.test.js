// tests/unit/attempt.model.test.js
// Module 30 Sprint 02 — AssessmentAttempt & AssessmentResponse Models, Single-Active Index & RBAC Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src, serverRequire } = require('../helpers/server');
const mongoose = serverRequire('mongoose');

const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentResponse = src('models/AssessmentResponse');
const { ASSESSMENT_ATTEMPT, roleHasPermission } = src('authorization/permissions');
const { ROLES } = src('authorization/roles');

describe('Module 30 Sprint 02 — AssessmentAttempt & AssessmentResponse Models + RBAC', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AssessmentAttempt, AssessmentResponse);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope, single simultaneous active attempt partial unique index & unique response constraint', async () => {
    await assert.rejects(() => AssessmentAttempt.find({}), /TenantScopeError|without a valid tenant/i);
    await assert.rejects(() => AssessmentResponse.find({}), /TenantScopeError|without a valid tenant/i);

    const instId = new mongoose.Types.ObjectId();
    const asmId = new mongoose.Types.ObjectId();
    const studentId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    const qId = new mongoose.Types.ObjectId();
    const aqId = new mongoose.Types.ObjectId();

    const t0 = new Date();
    const baseSnapshot = {
      title: 'Attempt Model Exam',
      assessmentType: 'class_test',
      durationMinutes: 45,
      totalMarks: 4,
      questionCount: 1,
      orderedItems: [
        {
          assessmentQuestionId: aqId,
          questionId: qId,
          questionVersion: 1,
          order: 1,
          questionType: 'single_choice',
          marks: 4,
        },
      ],
    };

    // Expiry <= startedAt rejected
    await assert.rejects(
      () =>
        AssessmentAttempt.create({
          instituteId: instId,
          assessmentId: asmId,
          studentId,
          startedByUserId: userId,
          attemptNumber: 1,
          attemptSeed: 'seed-bad',
          assessmentSnapshot: baseSnapshot,
          startedAt: t0,
          expiresAt: t0,
          totalQuestions: 1,
        }),
      /expiresAt|expiry/i
    );

    const tEnd = new Date(t0.getTime() + 45 * 60 * 1000);
    const att1 = await AssessmentAttempt.create({
      instituteId: instId,
      assessmentId: asmId,
      studentId,
      startedByUserId: userId,
      attemptNumber: 1,
      attemptSeed: 'seed-att-1',
      assessmentSnapshot: baseSnapshot,
      startedAt: t0,
      expiresAt: tEnd,
      totalQuestions: 1,
    });
    assert.equal(att1.status, 'in_progress');

    // Second simultaneous in_progress attempt for same (assessmentId, studentId) rejected by partial unique index
    await assert.rejects(
      () =>
        AssessmentAttempt.create({
          instituteId: instId,
          assessmentId: asmId,
          studentId,
          startedByUserId: userId,
          attemptNumber: 2,
          attemptSeed: 'seed-att-2',
          assessmentSnapshot: baseSnapshot,
          startedAt: t0,
          expiresAt: tEnd,
          totalQuestions: 1,
        }),
      (err) => err && err.code === 11000
    );

    // Transition att1 -> submitted frees partial unique slot for attemptNumber: 2
    await AssessmentAttempt.updateOne({ _id: att1._id }, { $set: { status: 'submitted', submittedAt: new Date() } }).byTenant(instId);
    const att2 = await AssessmentAttempt.create({
      instituteId: instId,
      assessmentId: asmId,
      studentId,
      startedByUserId: userId,
      attemptNumber: 2,
      attemptSeed: 'seed-att-2',
      assessmentSnapshot: baseSnapshot,
      startedAt: t0,
      expiresAt: tEnd,
      totalQuestions: 1,
    });
    assert.equal(att2.attemptNumber, 2);

    // AssessmentResponse uniqueness
    await AssessmentResponse.create({
      instituteId: instId,
      attemptId: att2._id,
      assessmentId: asmId,
      studentId,
      questionId: qId,
      questionType: 'single_choice',
      order: 1,
      responsePayload: { selectedOptionIds: ['o1'] },
      isAnswered: true,
      responseStatus: 'answered',
    });

    await assert.rejects(
      () =>
        AssessmentResponse.create({
          instituteId: instId,
          attemptId: att2._id,
          assessmentId: asmId,
          studentId,
          questionId: qId,
          questionType: 'single_choice',
          order: 1,
        }),
      (err) => err && err.code === 11000
    );
  });

  it('assigns ASSESSMENT_ATTEMPT permissions strictly by role', () => {
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_START), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_SAVE), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_SUBMIT), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_MANAGE), false);

    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_MANAGE), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_SUBMIT), false);

    assert.equal(roleHasPermission(ROLES.PARENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ_OWN), true);
    assert.equal(roleHasPermission(ROLES.PARENT, ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_START), false);

    for (const perm of Object.values(ASSESSMENT_ATTEMPT)) {
      assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, perm), false);
    }
  });
});
