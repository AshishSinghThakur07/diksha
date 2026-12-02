const records = require('../helpers/academicRecords');
// tests/unit/assignment.model.test.js
// Module 24 Sprint 02 — Assignment & AssignmentSubmission Model, Indexes, Validation & RBAC Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { src, serverRequire } = require('../helpers/server');
const mongoose = serverRequire('mongoose');

const Assignment = src('models/Assignment');
const AssignmentSubmission = src('models/AssignmentSubmission');
const { ASSIGNMENT, roleHasPermission } = src('authorization/permissions');
const { ROLES } = src('authorization/roles');

describe('Module 24 Sprint 02 — Assignment Models & RBAC', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assignment, AssignmentSubmission);
  });

  after(async () => {
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
  });

  it('enforces tenantScope, unique submission attempts, marks validation, and role permissions', async () => {
    await assert.rejects(() => Assignment.find({}), /TenantScopeError|without a valid tenant/i);
    await assert.rejects(() => AssignmentSubmission.find({}), /TenantScopeError|without a valid tenant/i);

    const { instituteId: instId, userId, branchId } = await records.tenantRecords();
    const batchId = new mongoose.Types.ObjectId();
    const { _id: studentId } = await records.student(instId,branchId);

    // Passing marks > maximumMarks rejected
    await assert.rejects(
      () =>
        Assignment.create({
          instituteId: instId,
          title: 'Invalid Marks Homework',
          maximumMarks: 20,
          passingMarks: 25,
          dueAt: new Date(Date.now() + 86400000),
          batchIds: [batchId],
          createdBy: userId,
        }),
      /Passing marks cannot exceed maximum marks/
    );

    const asg = await Assignment.create({
      instituteId: instId,
      title: 'Thermodynamics Problem Set',
      maximumMarks: 50,
      passingMarks: 20,
      dueAt: new Date(Date.now() + 86400000),
      batchIds: [batchId],
      createdBy: userId,
    });

    await AssignmentSubmission.create({
      instituteId: instId,
      assignmentId: asg._id,
      studentId,
      submittedByUserId: userId,
      attemptNumber: 1,
      submissionType: 'text',
      textResponse: 'First attempt answer.',
    });

    // Duplicate (instituteId, assignmentId, studentId, attemptNumber) rejected cleanly
    await assert.rejects(
      () =>
        AssignmentSubmission.create({
          instituteId: instId,
          assignmentId: asg._id,
          studentId,
          submittedByUserId: userId,
          attemptNumber: 1,
          submissionType: 'text',
          textResponse: 'Race condition duplicate attempt.',
        }),
      (err) => err && err.code === 11000
    );

    // RBAC matrix sanity
    assert.equal(roleHasPermission(ROLES.SUPER_ADMIN, ASSIGNMENT.ASSIGNMENT_READ), false);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSIGNMENT.ASSIGNMENT_SUBMIT), true);
    assert.equal(roleHasPermission(ROLES.STUDENT, ASSIGNMENT.ASSIGNMENT_EVALUATE), false);
    assert.equal(roleHasPermission(ROLES.PARENT, ASSIGNMENT.ASSIGNMENT_READ), true);
    assert.equal(roleHasPermission(ROLES.PARENT, ASSIGNMENT.ASSIGNMENT_SUBMIT), false);
    assert.equal(roleHasPermission(ROLES.TUTOR, ASSIGNMENT.ASSIGNMENT_EVALUATE), true);
  });
});
