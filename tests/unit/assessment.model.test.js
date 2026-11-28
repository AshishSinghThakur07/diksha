// tests/unit/assessment.model.test.js
// Module 29 Sprint 02 — Assessment & AssessmentQuestion Snapshot Models + RBAC Permission Matrix Unit Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src, serverRequire } = require('../helpers/server');
const mongoose = serverRequire('mongoose');

const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const { ASSESSMENT, roleHasPermission } = src('authorization/permissions');
const { ROLES } = src('authorization/roles');

describe('Module 29 Sprint 02 — Assessment & AssessmentQuestion Models + RBAC', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, AssessmentQuestion);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope, schedule/mark invariants, unique assessment-question constraint & answer-key secrecy', async () => {
    await assert.rejects(() => Assessment.find({}), /TenantScopeError|without a valid tenant/i);
    await assert.rejects(() => AssessmentQuestion.find({}), /TenantScopeError|without a valid tenant/i);

    const instId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    // Schedule window invariant: endsAt <= startsAt rejected
    const t0 = new Date('2026-12-01T10:00:00Z');
    await assert.rejects(
      () =>
        Assessment.create({
          instituteId: instId,
          title: 'Invalid Window Exam',
          startsAt: t0,
          endsAt: t0,
          durationMinutes: 60,
          createdBy: userId,
        }),
      /End time must be strictly after start time/i
    );

    // Passing marks > totalMarks rejected
    await assert.rejects(
      () =>
        Assessment.create({
          instituteId: instId,
          title: 'Invalid Marks Exam',
          totalMarks: 20,
          passingMarks: 25,
          durationMinutes: 60,
          createdBy: userId,
        }),
      /Passing marks cannot exceed total marks/i
    );

    const asm = await Assessment.create({
      instituteId: instId,
      title: 'Midterm Physics Evaluation',
      assessmentType: 'unit_test',
      durationMinutes: 45,
      totalMarks: 4,
      passingMarks: 2,
      questionCount: 1,
      createdBy: userId,
    });

    const qId = new mongoose.Types.ObjectId();
    const aq = await AssessmentQuestion.create({
      instituteId: instId,
      assessmentId: asm._id,
      assessmentVersion: 1,
      questionId: qId,
      questionVersion: 1,
      order: 1,
      marks: 4,
      negativeMarks: 1,
      questionType: 'single_choice',
      questionSnapshot: {
        questionText: 'What is SI unit of force?',
        options: [{ optionId: 'o1', text: 'Newton' }, { optionId: 'o2', text: 'Joule' }],
        typeConfig: {},
      },
      snapshotAnswerKey: { correctOptionIds: ['o1'] },
      snapshotExplanation: 'Force = ma -> Newton.',
      createdBy: userId,
    });

    // Default query hides snapshotAnswerKey and snapshotExplanation (select: false)
    const publicRow = await AssessmentQuestion.findById(aq._id).byTenant(instId).lean();
    assert.equal(publicRow.snapshotAnswerKey, undefined);
    assert.equal(publicRow.snapshotExplanation, undefined);

    // Explicit +snapshotAnswerKey works for evaluators and toSafeJSON strips it when disallowed
    const secretDoc = await AssessmentQuestion.findById(aq._id).select('+snapshotAnswerKey +snapshotExplanation').byTenant(instId);
    assert.deepEqual(secretDoc.toSafeJSON({ includeAnswerKey: true }).snapshotAnswerKey, { correctOptionIds: ['o1'] });
    assert.equal(secretDoc.toSafeJSON({ includeAnswerKey: false }).snapshotAnswerKey, undefined);

    // Duplicate question in same (assessmentId, assessmentVersion) rejected
    await assert.rejects(
      () =>
        AssessmentQuestion.create({
          instituteId: instId,
          assessmentId: asm._id,
          assessmentVersion: 1,
          questionId: qId,
          order: 2,
          marks: 2,
          questionType: 'single_choice',
          questionSnapshot: { questionText: 'Duplicate question' },
          createdBy: userId,
        }),
      (err) => err && err.code === 11000
    );
  });

  it('assigns Module 29 ASSESSMENT permissions safely across all roles', () => {
    for (const perm of Object.values(ASSESSMENT)) {
      assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, perm), true);
      assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, perm), true);
      assert.equal(roleHasPermission(ROLES.TUTOR, perm), true);
      assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, perm), false);
    }
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT.ASSESSMENT_READ), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSESSMENT.ASSESSMENT_CREATE), false);
    assert.equal(roleHasPermission(ROLES.PARENT, ASSESSMENT.ASSESSMENT_READ), true);
    assert.equal(roleHasPermission(ROLES.PARENT, ASSESSMENT.ASSESSMENT_PUBLISH), false);
  });
});
