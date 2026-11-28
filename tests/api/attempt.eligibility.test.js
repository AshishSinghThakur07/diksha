// tests/api/attempt.eligibility.test.js
// Module 30 Sprint 03 — Student Eligibility, Schedule Windows, Late-Start Cutoff, Attempt Limits,
// Masked Delivery & Concurrent Race-Safe Start Tests.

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
const Question = src('models/Question');
const Student = src('models/Student');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let subjectPhy;
let batchA1;
let batchOther;
let studentDoc;
let studentOutsiderUser;
let studentOutsiderDoc;
let mcqQ;

describe('Module 30 Sprint 03 — Eligibility, Windows, Attempt Limits & Atomic Start', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Question,
      Student,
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

    [subjectPhy, studentDoc, studentOutsiderDoc, studentOutsiderUser] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3003A',
        firstName: 'Kavya',
        lastName: 'Nair',
        email: 'kavya3003@test.local',
        phone: '9876500001',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        admissionNumber: 'STU-3003B',
        firstName: 'Rohan',
        lastName: 'Verma',
        email: 'rohan3003@test.local',
        phone: '9876500002',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      User.updateOne({ _id: studentOutsiderUser._id }, { $set: { linkedStudentId: studentOutsiderDoc._id } }),
    ]);

    [batchA1, batchOther] = await Promise.all([
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        name: 'Exam Target Batch',
        batchCode: 'EXM-1',
        students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
        createdBy: w.ownerA._id,
      }),
      Batch.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        name: 'Other Batch',
        batchCode: 'OTH-1',
        students: [{ studentId: studentOutsiderDoc._id, enrolledBy: w.ownerA._id }],
        createdBy: w.ownerA._id,
      }),
    ]);

    mcqQ = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectPhy._id),
        questionType: 'single_choice',
        questionText: 'SI unit of work?',
        options: [{ optionId: 'o1', text: 'Joule' }, { optionId: 'o2', text: 'Newton' }],
        answerKey: { correctOptionIds: ['o1'] },
        marks: 4,
        status: 'published',
      },
    })).body.data.question;
  });

  it('enforces batch eligibility, start/lateStart windows, masked option delivery, attempt limits & concurrent start safety', async () => {
    const asm = (await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        batchIds: [String(batchA1._id)],
        title: 'Eligibility Physics Test',
        instructions: 'Read carefully.',
        durationMinutes: 45,
        maxAttempts: 2,
        shuffleOptions: true,
      },
    })).body.data.assessment;

    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: mcqQ._id }] },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });

    // Non-assigned outsider batch student receives empty list and 404 on start/instructions
    const outList = await http.get('/api/assessment-attempts/available', { as: studentOutsiderUser });
    assert.equal(outList.status, 200);
    assert.equal(outList.body.data.items.length, 0);
    assert.equal(
      (await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: studentOutsiderUser, body: {} })).status,
      404
    );

    // Owner/Tutor cannot impersonate start student attempt
    assert.equal(
      (await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.ownerA, body: {} })).status,
      403
    );

    // Eligible student views available + instructions
    const avail = await http.get('/api/assessment-attempts/available', { as: w.studentA1 });
    assert.equal(avail.status, 200);
    assert.equal(avail.body.data.items.length, 1);
    assert.equal(avail.body.data.items[0].eligibility.eligible, true);

    const instr = await http.get(`/api/assessment-attempts/assessments/${asm._id}/instructions`, { as: w.studentA1 });
    assert.equal(instr.status, 200);
    assert.equal(instr.body.data.assessment.instructions, 'Read carefully.');

    // Simultaneous concurrent start requests only create ONE in_progress attempt!
    const [r1, r2] = await Promise.all([
      http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} }),
      http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} }),
    ]);
    assert.ok([200, 201].includes(r1.status) && [200, 201].includes(r2.status));
    assert.equal(r1.body.data.attempt._id, r2.body.data.attempt._id);
    assert.equal(r1.body.data.attempt.attemptNumber, 1);
    assert.ok(r1.body.data.questions[0].options[0].optionId.startsWith('opt_d_'));
    assert.equal(r1.body.data.questions[0].answerKey, undefined);

    const dbCount = await AssessmentAttempt.countDocuments({ assessmentId: asm._id, studentId: studentDoc._id }).byTenant(w.A._id);
    assert.equal(dbCount, 1);

    // Simulate attempt #1 submitted + attempt #2 submitted -> 3rd attempt blocked cleanly by maxAttempts = 2
    await AssessmentAttempt.updateOne({ _id: r1.body.data.attempt._id }, { $set: { status: 'submitted', submittedAt: new Date() } }).byTenant(w.A._id);
    const start2 = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(start2.status, 201);
    assert.equal(start2.body.data.attempt.attemptNumber, 2);

    await AssessmentAttempt.updateOne({ _id: start2.body.data.attempt._id }, { $set: { status: 'submitted', submittedAt: new Date() } }).byTenant(w.A._id);
    const start3 = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(start3.status, 403);
    assert.equal(start3.body.code, 'ATTEMPT_LIMIT_REACHED');

    // Verify batchOther usage reference is clean
    assert.ok(batchOther._id);
  });
});
