// tests/api/attempt.runtime.test.js
// Module 30 Sprint 04 — Runtime Inspection, Resume, Response State, Status & Staff Audit/Invalidation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');
const f = require('../helpers/factories');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let subjectMath;
let batchA1;
let studentDoc;
let student2User;
let student2Doc;
let parentDoc;
let q1;

describe('Module 30 Sprint 04 — Attempt Runtime APIs, Resume, Status & Ownership Isolation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Parent,
      Question,
      Student,
      StudentGuardian,
      Subject,
      User
    );
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectMath, studentDoc, student2Doc, student2User, parentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MATH', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3004A',
        firstName: 'Diya',
        lastName: 'Sen',
        email: 'diya3004@test.local',
        phone: '9876501001',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3004B',
        firstName: 'Aman',
        lastName: 'Kulkarni',
        email: 'aman3004@test.local',
        phone: '9876501002',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Suresh',
        lastName: 'Sen',
        email: 'suresh3004@test.local',
        phone: '9876501009',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      User.updateOne({ _id: student2User._id }, { $set: { linkedStudentId: student2Doc._id } }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: studentDoc._id,
        parentId: parentDoc._id,
        relationshipType: 'FATHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Math Warriors',
      batchCode: 'MW-1',
      students: [
        { studentId: studentDoc._id, enrolledBy: w.ownerA._id },
        { studentId: student2Doc._id, enrolledBy: w.ownerA._id },
      ],
      createdBy: w.ownerA._id,
    });

    q1 = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectMath._id),
        questionType: 'single_choice',
        questionText: 'Derivative of x^2?',
        options: [{ optionId: 'o1', text: '2x' }, { optionId: 'o2', text: 'x' }],
        answerKey: { correctOptionIds: ['o1'] },
        marks: 4,
        status: 'published',
      },
    })).body.data.question;
  });

  it('serves attempt bundle, resume, response state & status cleanly while isolating peer students and allowing staff invalidation', async () => {
    const asm = (await http.post('/api/assessments', {
      as: w.ownerA,
      body: { branchId: String(w.a1._id), batchIds: [String(batchA1._id)], title: 'Runtime Calculus Quiz', durationMinutes: 30 },
    })).body.data.assessment;
    await http.post(`/api/assessments/${asm._id}/questions`, { as: w.ownerA, body: { items: [{ questionId: q1._id }] } });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });

    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(startRes.status, 201);
    const attId = startRes.body.data.attempt._id;

    // Student inspects attempt, resumes, checks response state & status
    const getRes = await http.get(`/api/assessment-attempts/${attId}`, { as: w.studentA1 });
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.questions[0].answerKey, undefined);

    const resRes = await http.get(`/api/assessment-attempts/${attId}/resume`, { as: w.studentA1 });
    assert.equal(resRes.status, 200);
    assert.equal(resRes.body.data.resumable, true);

    const stateRes = await http.get(`/api/assessment-attempts/${attId}/responses`, { as: w.studentA1 });
    assert.equal(stateRes.status, 200);
    assert.equal(stateRes.body.data.summary.totalQuestions, 1);

    const statusRes = await http.get(`/api/assessment-attempts/${attId}/status`, { as: w.studentA1 });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.unansweredCount, 1);

    // Parent reads linked child's attempt status safely without answer keys or save/resume ability
    const parStatus = await http.get(`/api/assessment-attempts/${attId}/status`, { as: w.parentA1 });
    assert.equal(parStatus.status, 200);
    assert.equal((await http.get(`/api/assessment-attempts/${attId}/resume`, { as: w.parentA1 })).status, 403);

    // Peer enrolled student2 CANNOT read or access student1's attempt
    assert.equal((await http.get(`/api/assessment-attempts/${attId}`, { as: student2User })).status, 404);
    assert.equal((await http.get(`/api/assessment-attempts/${attId}/status`, { as: student2User })).status, 404);

    // Owner lists attempts for assessment & invalidates cleanly
    const staffList = await http.get(`/api/assessment-attempts/assessments/${asm._id}/attempts`, { as: w.ownerA });
    assert.equal(staffList.status, 200);
    assert.equal(staffList.body.data.items.length, 1);

    // Student cannot invalidate attempts
    assert.equal(
      (await http.post(`/api/assessment-attempts/${attId}/invalidate`, { as: w.studentA1, body: { reason: 'Self hack' } })).status,
      403
    );

    const invRes = await http.post(`/api/assessment-attempts/${attId}/invalidate`, {
      as: w.ownerA,
      body: { reason: 'Device integrity violation' },
    });
    assert.equal(invRes.status, 200);
    assert.equal(invRes.body.data.attempt.status, 'invalidated');

    const postInvResume = await http.get(`/api/assessment-attempts/${attId}/resume`, { as: w.studentA1 });
    assert.equal(postInvResume.status, 200);
    assert.equal(postInvResume.body.data.resumable, false);
  });
});
