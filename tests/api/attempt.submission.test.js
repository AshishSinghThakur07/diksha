// tests/api/attempt.submission.test.js
// Module 30 Sprint 08 — Manual Submission, Idempotent Retries, Concurrency Races, Grace Buffer & Multi-Attempt Flow Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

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
let subjectBio;
let batchA1;
let studentDoc;
let q1;
let q2;

describe('Module 30 Sprint 08 — Manual & Auto-Submission, Idempotency & Multi-Attempt Continuity', () => {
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

    [subjectBio, studentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO308', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3008A',
        firstName: 'Meera',
        lastName: 'Das',
        email: 'meera3008@test.local',
        phone: '9876501088',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Submission Batch',
      batchCode: 'SB-3008',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    q1 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectBio._id),
          questionType: 'single_choice',
          questionText: 'Powerhouse of the cell?',
          options: [{ optionId: 'o1', text: 'Mitochondria' }, { optionId: 'o2', text: 'Nucleus' }],
          answerKey: { correctOptionIds: ['o1'] },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    q2 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectBio._id),
          questionType: 'true_false',
          questionText: 'DNA is double stranded in humans.',
          options: [{ optionId: 't', text: 'True' }, { optionId: 'f', text: 'False' }],
          answerKey: { correctOptionIds: ['t'] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;
  });

  const makePublishedExam = async ({ maxAttempts = 2, submissionPolicy = 'strict_auto_submit' } = {}) => {
    const asm = (
      await http.post('/api/assessments', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectBio._id),
          batchIds: [String(batchA1._id)],
          title: 'Bio Submit Exam',
          durationMinutes: 20,
          maxAttempts,
          passingMarks: 2,
          submissionPolicy,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 60 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: q1._id }, { questionId: q2._id }] },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });
    return asm;
  };

  it('finalizes manual submission atomically, supports idempotent retries, blocks post-submit edits & preserves isolation across attempts', async () => {
    const asm = await makePublishedExam({ maxAttempts: 2 });

    const s1 = (await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} })).body.data;
    const att1Id = s1.attempt._id;
    const opt1 = s1.questions[0].options[0].optionId;

    await http.put(`/api/assessment-attempts/${att1Id}/responses/${q1._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [opt1] } },
    });

    const subReq = { clientSubmitRequestId: 'sub-req-1' };
    const subRes = await http.post(`/api/assessment-attempts/${att1Id}/submit`, { as: w.studentA1, body: subReq });
    assert.equal(subRes.status, 200);
    assert.equal(subRes.body.data.submitted, true);
    assert.equal(subRes.body.data.attempt.status, 'submitted');
    assert.equal(subRes.body.data.summary.answeredCount, 1);
    assert.equal(subRes.body.data.summary.unansweredCount, 1);
    assert.equal(subRes.body.data.attempt.answerKey, undefined);

    // Same clientSubmitRequestId returns idempotent receipt cleanly
    const dupSub = await http.post(`/api/assessment-attempts/${att1Id}/submit`, { as: w.studentA1, body: subReq });
    assert.equal(dupSub.status, 200);
    assert.equal(dupSub.body.data.deduplicated, true);

    // Distinct second submit call fails cleanly with 409 ATTEMPT_ALREADY_SUBMITTED
    const secondSub = await http.post(`/api/assessment-attempts/${att1Id}/submit`, {
      as: w.studentA1,
      body: { clientSubmitRequestId: 'sub-req-2' },
    });
    assert.equal(secondSub.status, 409);
    assert.equal(secondSub.body.code, 'ATTEMPT_ALREADY_SUBMITTED');

    // Editing response after submit is strictly blocked
    const lateEdit = await http.put(`/api/assessment-attempts/${att1Id}/responses/${q2._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [s1.questions[1].options[0].optionId] } },
    });
    assert.equal(lateEdit.status, 409);
    assert.equal(lateEdit.body.code, 'ATTEMPT_NOT_EDITABLE');

    // Student starts attempt #2 -> starts clean with 0 answers without mutating attempt #1 responses
    const s2 = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(s2.status, 201);
    assert.equal(s2.body.data.attempt.attemptNumber, 2);
    assert.equal(s2.body.data.attempt.answeredCount, 0);
  });

  it('rejects late submission on strict_auto_submit and transitions atomically, while allowing grace_buffer manual submission within 15s only', async () => {
    const strictAsm = await makePublishedExam({ submissionPolicy: 'strict_auto_submit' });
    const graceAsm = await makePublishedExam({ submissionPolicy: 'grace_buffer' });

    const stStrict = (await http.post(`/api/assessment-attempts/assessments/${strictAsm._id}/start`, { as: w.studentA1, body: {} })).body.data.attempt;
    const stGrace = (await http.post(`/api/assessment-attempts/assessments/${graceAsm._id}/start`, { as: w.studentA1, body: {} })).body.data.attempt;

    // 4s past expiresAt: strict fails cleanly and flips to auto_submitted; grace accepts manual submission
    const fourSecAgo = new Date(Date.now() - 4000);
    await AssessmentAttempt.collection.updateMany(
      { _id: { $in: [new AssessmentAttempt.base.Types.ObjectId(stStrict._id), new AssessmentAttempt.base.Types.ObjectId(stGrace._id)] } },
      { $set: { expiresAt: fourSecAgo } }
    );

    const lateStrict = await http.post(`/api/assessment-attempts/${stStrict._id}/submit`, { as: w.studentA1, body: {} });
    assert.equal(lateStrict.status, 409);
    assert.equal(lateStrict.body.code, 'ATTEMPT_EXPIRED');
    const strictDb = await AssessmentAttempt.findById(stStrict._id).byTenant(w.A._id).lean();
    assert.equal(strictDb.status, 'auto_submitted');

    const graceWithin = await http.post(`/api/assessment-attempts/${stGrace._id}/submit`, {
      as: w.studentA1,
      body: { clientSubmitRequestId: 'grace-ok' },
    });
    assert.equal(graceWithin.status, 200);
    assert.equal(graceWithin.body.data.attempt.status, 'submitted');

    // Attempt #2 on grace_buffer expired 25s ago (> 15s grace window) rejects and transitions to auto_submitted
    const stGrace2 = (await http.post(`/api/assessment-attempts/assessments/${graceAsm._id}/start`, { as: w.studentA1, body: {} })).body.data.attempt;
    await AssessmentAttempt.collection.updateOne(
      { _id: new AssessmentAttempt.base.Types.ObjectId(stGrace2._id) },
      { $set: { expiresAt: new Date(Date.now() - 25000) } }
    );
    const lateGrace = await http.post(`/api/assessment-attempts/${stGrace2._id}/submit`, { as: w.studentA1, body: {} });
    assert.equal(lateGrace.status, 409);
    assert.equal(lateGrace.body.code, 'ATTEMPT_EXPIRED');
    const grace2Db = await AssessmentAttempt.findById(stGrace2._id).byTenant(w.A._id).lean();
    assert.equal(grace2Db.status, 'auto_submitted');
  });
});
