// tests/api/attempt.timerRecovery.test.js
// Module 30 Sprint 07 — Server-Authoritative Timer, Heartbeat Sync, Browser Refresh Recovery & Expiry Scheduler Tests.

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
const {
  reconcileExpiredAttempts,
  startAttemptExpiryScheduler,
  stopAttemptExpiryScheduler,
} = src('jobs/attemptExpiryScheduler');

let http;
let w;
let subjectChem;
let batchA1;
let studentDoc;
let q1;
let q2;

describe('Module 30 Sprint 07 — Server Timer, Clock Sync, Refresh Recovery & Background Expiry Scheduler', () => {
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
    stopAttemptExpiryScheduler();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    stopAttemptExpiryScheduler();
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectChem, studentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHEM307', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3007A',
        firstName: 'Arjun',
        lastName: 'Nair',
        email: 'arjun3007@test.local',
        phone: '9876501077',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Timer Batch',
      batchCode: 'TB-3007',
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    q1 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectChem._id),
          questionType: 'single_choice',
          questionText: 'Atomic number of Carbon?',
          options: [{ optionId: 'c1', text: '6' }, { optionId: 'c2', text: '12' }],
          answerKey: { correctOptionIds: ['c1'] },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    q2 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectChem._id),
          questionType: 'numerical',
          questionText: 'Molar mass of H2O (g/mol)?',
          typeConfig: { numerical: { unit: 'g/mol', decimalPrecision: 1 } },
          answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 18, tolerance: 0 } },
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;
  });

  const buildTimedAssessment = async ({ endsOffsetMs = 60 * 60000, durationMinutes = 30, submissionPolicy = 'strict_auto_submit' } = {}) => {
    const asm = (
      await http.post('/api/assessments', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectChem._id),
          batchIds: [String(batchA1._id)],
          title: 'Timer Sync Chemistry Exam',
          durationMinutes,
          passingMarks: 2,
          submissionPolicy,
          shuffleQuestions: true,
          shuffleOptions: true,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + endsOffsetMs).toISOString(),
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

  it('clamps expiresAt against assessment endsAt, returns server heartbeat timer, and recovers full order/answers on browser reload', async () => {
    // 60 min duration clamped strictly to window end (+4 minutes)
    const asm = await buildTimedAssessment({ durationMinutes: 60, endsOffsetMs: 4 * 60000 });
    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(startRes.status, 201);
    const { attempt, questions } = startRes.body.data;
    assert.ok(startRes.body.data.timer.remainingSeconds <= 241);

    const mcqQ = questions.find((q) => q.questionId === String(q1._id));
    const opt6 = mcqQ.options.find((o) => o.text === '6');
    await http.put(`/api/assessment-attempts/${attempt._id}/responses/${q1._id}`, {
      as: w.studentA1,
      body: { response: { selectedOptionIds: [opt6.optionId] }, currentQuestionIndex: 1 },
    });

    // Heartbeat endpoint
    const hb = await http.get(`/api/assessment-attempts/${attempt._id}/timer`, { as: w.studentA1 });
    assert.equal(hb.status, 200);
    assert.equal(hb.body.data.timer.isExpired, false);
    assert.ok(hb.body.data.timer.serverNow);
    assert.equal(hb.body.data.summary.answeredCount, 1);

    // Simulated browser refresh recovers exact same shuffled order, masked optionIds & saved draft
    const reloadRes = await http.get(`/api/assessment-attempts/${attempt._id}/resume`, { as: w.studentA1 });
    assert.equal(reloadRes.status, 200);
    assert.equal(reloadRes.body.data.resumable, true);
    assert.deepEqual(
      reloadRes.body.data.questions.map((q) => q.questionId),
      questions.map((q) => q.questionId)
    );
    const reloadedMcq = reloadRes.body.data.questions.find((q) => q.questionId === String(q1._id));
    assert.deepEqual(reloadedMcq.savedState.responsePayload.selectedOptionIds, [opt6.optionId]);
  });

  it('auto-submits expired strict attempts via background worker and respects grace_buffer window before worker sweep', async () => {
    const strictAsm = await buildTimedAssessment({ submissionPolicy: 'strict_auto_submit' });
    const graceAsm = await buildTimedAssessment({ submissionPolicy: 'grace_buffer' });

    const s1 = (await http.post(`/api/assessment-attempts/assessments/${strictAsm._id}/start`, { as: w.studentA1, body: {} })).body.data.attempt;
    const s2 = (await http.post(`/api/assessment-attempts/assessments/${graceAsm._id}/start`, { as: w.studentA1, body: {} })).body.data.attempt;

    // Force both attempts to have expired 5 seconds ago
    const fiveSecAgo = new Date(Date.now() - 5000);
    await AssessmentAttempt.collection.updateMany(
      { _id: { $in: [new AssessmentAttempt.base.Types.ObjectId(s1._id), new AssessmentAttempt.base.Types.ObjectId(s2._id)] } },
      { $set: { expiresAt: fiveSecAgo } }
    );

    startAttemptExpiryScheduler({ intervalMs: 60000 });
    const sweep1 = await reconcileExpiredAttempts({ instituteId: w.A._id, now: new Date() });
    assert.equal(sweep1.autoSubmittedCount, 1);

    const strictAfter = await AssessmentAttempt.findById(s1._id).byTenant(w.A._id).lean();
    const graceAfter = await AssessmentAttempt.findById(s2._id).byTenant(w.A._id).lean();
    assert.equal(strictAfter.status, 'auto_submitted');
    assert.equal(graceAfter.status, 'in_progress');

    // Sweep after 20s (> 15s grace window) auto-submits the grace_buffer attempt cleanly
    const sweep2 = await reconcileExpiredAttempts({
      instituteId: w.A._id,
      now: new Date(Date.now() + 20000),
    });
    assert.equal(sweep2.autoSubmittedCount, 1);

    const graceFinal = await AssessmentAttempt.findById(s2._id).byTenant(w.A._id).lean();
    assert.equal(graceFinal.status, 'auto_submitted');

    // Heartbeat on auto-submitted attempt reports zero remaining and auto_submitted state
    const hb = await http.get(`/api/assessment-attempts/${s1._id}/timer`, { as: w.studentA1 });
    assert.equal(hb.status, 200);
    assert.equal(hb.body.data.timer.remainingSeconds, 0);
    assert.equal(hb.body.data.timer.isExpired, true);
    assert.equal(hb.body.data.status, 'auto_submitted');

    // Staff list also reflects freshly reconciled attempts
    const staffList = await http.get(`/api/assessment-attempts/assessments/${graceAsm._id}/attempts`, { as: w.ownerA });
    assert.equal(staffList.status, 200);
    assert.equal(staffList.body.data.items[0].status, 'auto_submitted');
  });
});
