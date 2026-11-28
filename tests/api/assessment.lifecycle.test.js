// tests/api/assessment.lifecycle.test.js
// Module 29 Sprint 07 — Scheduling Windows, Lifecycle Transitions, Unpublish Guards, Scheduler & Key-Stripped Preview.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
const Question = src('models/Question');
const Student = src('models/Student');
const Subject = src('models/Subject');
const User = src('models/User');
const { reconcileAssessments } = src('jobs/assessmentScheduler');

let http;
let w;
let subjectSci;
let batchA1;
let studentDoc;
let sampleQ;

describe('Module 29 Sprint 07 — Scheduling, State Machine Lifecycle & Safe Preview', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Assessment, AssessmentQuestion, Batch, Question, Student, Subject, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectSci, studentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Science', subjectCode: 'SCI', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-2907',
        firstName: 'Kiran',
        lastName: 'Patel',
        email: 'kiran2907@test.local',
        phone: '9876543211',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Science Starters',
      batchCode: 'SCI-1',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    sampleQ = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectSci._id),
        questionType: 'single_choice',
        questionText: 'Chemical formula of water?',
        options: [{ optionId: 'o1', text: 'H2O' }, { optionId: 'o2', text: 'CO2' }],
        answerKey: { correctOptionIds: ['o1'] },
        explanation: 'Two hydrogen, one oxygen.',
        marks: 4,
        status: 'published',
      },
    })).body.data.question;
  });

  it('prevents publishing empty assessments, runs scheduled -> active -> closed windows, blocks unauthorized key preview, and guards unpublish', async () => {
    const emptyAsm = (await http.post('/api/assessments', {
      as: w.ownerA,
      body: { branchId: String(w.a1._id), batchIds: [String(batchA1._id)], title: 'Empty Publish Fail' },
    })).body.data.assessment;

    // Cannot publish with 0 questions
    const emptyPub = await http.post(`/api/assessments/${emptyAsm._id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(emptyPub.status, 400);
    assert.equal(emptyPub.body.code, 'INVALID_ASSESSMENT_CONFIGURATION');

    // Add question & schedule future publish window
    const addRes = await http.post(`/api/assessments/${emptyAsm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: sampleQ._id }] },
    });
    assert.equal(addRes.status, 200, JSON.stringify(addRes.body));

    const tPub = new Date(Date.now() + 60 * 60 * 1000);
    const tStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const tEnd = new Date(Date.now() + 3 * 60 * 60 * 1000);

    const schedRes = await http.post(`/api/assessments/${emptyAsm._id}/publish`, {
      as: w.ownerA,
      body: { scheduledPublishAt: tPub.toISOString(), startsAt: tStart.toISOString(), endsAt: tEnd.toISOString() },
    });
    assert.equal(schedRes.status, 200, JSON.stringify(schedRes.body));
    assert.equal(schedRes.body.data.assessment.status, 'scheduled');
    assert.equal(schedRes.body.data.assessment.snapshotLocked, true);

    // Student cannot see scheduled assessments before publish time
    assert.equal((await http.get(`/api/assessments/${emptyAsm._id}/preview`, { as: w.studentA1 })).status, 404);

    // Scheduler advances past publish time -> PUBLISHED (visible to assigned student, zero answerKey!)
    await reconcileAssessments({ instituteId: w.A._id, now: new Date(tPub.getTime() + 1000) });
    const midDoc = await Assessment.findById(emptyAsm._id).byTenant(w.A._id).lean();
    assert.equal(midDoc.status, 'published');

    // Student previews with ?includeAnswerKey=true -> server strips answerKey & explanation completely!
    const stuPrev = await http.get(`/api/assessments/${emptyAsm._id}/preview?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(stuPrev.status, 200);
    assert.equal(stuPrev.body.data.includeAnswerKey, false);
    assert.equal(stuPrev.body.data.questions[0].answerKey, undefined);
    assert.equal(stuPrev.body.data.questions[0].explanation, undefined);

    // Owner preview DOES receive protected answerKey
    const ownerPrev = await http.get(`/api/assessments/${emptyAsm._id}/preview?includeAnswerKey=true`, { as: w.ownerA });
    assert.equal(ownerPrev.status, 200);
    assert.equal(ownerPrev.body.data.includeAnswerKey, true);
    assert.deepEqual(ownerPrev.body.data.questions[0].answerKey.correctOptionIds, ['o1']);

    // Scheduler advances past startsAt -> ACTIVE, then past endsAt -> CLOSED
    await reconcileAssessments({ instituteId: w.A._id, now: new Date(tStart.getTime() + 1000) });
    assert.equal((await Assessment.findById(emptyAsm._id).byTenant(w.A._id).lean()).status, 'active');

    await reconcileAssessments({ instituteId: w.A._id, now: new Date(tEnd.getTime() + 1000) });
    assert.equal((await Assessment.findById(emptyAsm._id).byTenant(w.A._id).lean()).status, 'closed');

    // Archive closes lifecycle cleanly
    const archRes = await http.post(`/api/assessments/${emptyAsm._id}/archive`, { as: w.ownerA });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.assessment.status, 'archived');

    // Unpublish guard when attemptCount > 0
    const immediateAsm = (await http.post('/api/assessments', {
      as: w.ownerA,
      body: { branchId: String(w.a1._id), batchIds: [String(batchA1._id)], title: 'Attempt Guard Exam' },
    })).body.data.assessment;
    await http.post(`/api/assessments/${immediateAsm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: sampleQ._id }] },
    });
    await http.post(`/api/assessments/${immediateAsm._id}/publish`, { as: w.ownerA, body: {} });
    await Assessment.updateOne({ _id: immediateAsm._id }, { $set: { attemptCount: 1 } }).byTenant(w.A._id);

    const blockedUnpub = await http.post(`/api/assessments/${immediateAsm._id}/unpublish`, { as: w.ownerA });
    assert.equal(blockedUnpub.status, 409);
    assert.equal(blockedUnpub.body.code, 'ATTEMPTS_ALREADY_RECORDED');
  });
});
