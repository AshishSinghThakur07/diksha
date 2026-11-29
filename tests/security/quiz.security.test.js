// tests/security/quiz.security.test.js
// Module 32 Sprint 09 — Quiz Security Hardening (Tenant Isolation, Self-Practice Isolation,
// Answer-Key Secrecy, Concurrency Attempt Limit, Timer Manipulation Defense, XSS Sanitization & Notifications).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Notification = src('models/Notification');
const Question = src('models/Question');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;
let subjectA;
let batchA;
let stuA1;
let stuA2;
let stuB1;
let studentUserA2;
let studentUserB1;
let qSecret;
let quizBatchA;

describe('Module 32 Sprint 09 — Quiz Security Hardening & Notification Dispatch', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Notification,
      Question,
      Quiz,
      QuizAttempt,
      Student,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    unsubHooks = initNotificationHooks();
    http = await api.start();
  });

  after(async () => {
    if (unsubHooks) unsubHooks();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [subj, sA1, sA2, sB1] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MAT3209', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3209-A1',
        firstName: 'Aarav',
        lastName: 'Rao',
        email: 'aarav3209@test.local',
        phone: '9876503291',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3209-A2',
        firstName: 'Kavya',
        lastName: 'Iyer',
        email: 'kavya3209@test.local',
        phone: '9876503292',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.B._id,
        branchId: w.b1._id,
        admissionNumber: 'STU-3209-B1',
        firstName: 'Rohan',
        lastName: 'Das',
        email: 'rohan3209@test.local',
        phone: '9876503293',
        status: 'active',
        createdBy: w.ownerB._id,
      }),
    ]);

    subjectA = subj;
    stuA1 = sA1;
    stuA2 = sA2;
    stuB1 = sB1;

    studentUserA2 = await f.createUser(w.A._id, 'student');
    studentUserB1 = await f.createUser(w.B._id, 'student');
    await Promise.all([
      f.createMembership(studentUserA2._id, w.A._id, 'STUDENT', [w.a1._id]),
      f.createMembership(studentUserB1._id, w.B._id, 'STUDENT', [w.b1._id]),
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } }),
      User.updateOne({ _id: studentUserA2._id }, { $set: { linkedStudentId: stuA2._id } }),
      User.updateOne({ _id: studentUserB1._id }, { $set: { linkedStudentId: stuB1._id } }),
    ]);

    batchA = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'JEE Sec Batch',
      batchCode: 'JEE-3209',
      students: [{ studentId: stuA1._id }, { studentId: stuA2._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    qSecret = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectA._id),
          chapterNumber: 1,
          topic: 'Calculus',
          questionType: 'single_choice',
          questionText: 'Derivative of sin(x)?',
          options: [
            { optionId: 'o1', text: 'cos(x)' },
            { optionId: 'o2', text: '-cos(x)' },
          ],
          answerKey: { correctOptionIds: ['o1'] },
          explanation: 'SUPER_SECRET_SOLUTION_TOKEN_3209',
          marks: 4,
          negativeMarks: 1,
          status: 'published',
        },
      })
    ).body.data.question;

    const created = await http.post('/api/quizzes', {
      as: w.ownerA,
      body: {
        title: 'Calculus Security Quiz',
        description: 'Locked quiz test',
        quizType: 'chapter',
        subjectId: String(subjectA._id),
        visibility: 'batch_restricted',
        batchIds: [String(batchA._id)],
        durationMinutes: 15,
        attemptLimit: 1,
        scoringPolicy: 'custom_ratio',
        customNegativeRatio: 0.25,
        resultVisibility: 'immediate_with_explanations',
        showExplanations: true,
        allowReview: true,
      },
    });
    assert.equal(created.status, 201);
    quizBatchA = created.body.data.quiz;

    const addQ = await http.post(`/api/quizzes/${quizBatchA._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: String(qSecret._id) }] },
    });
    assert.equal(addQ.status, 200);
  });

  it('dispatches idempotent in-app notifications to enrolled students on quiz publish, never across tenants', async () => {
    const pub = await http.post(`/api/quizzes/${quizBatchA._id}/publish`, { as: w.ownerA });
    assert.equal(pub.status, 200);

    const notifsA1 = await Notification.find({
      recipientUserId: w.studentA1._id,
      'metadata.quizId': String(quizBatchA._id),
    })
      .byTenant(w.A._id)
      .lean();
    assert.equal(notifsA1.length, 1);
    assert.equal(notifsA1[0].category, 'assessment');
    assert.match(notifsA1[0].title, /Calculus Security Quiz/);

    const notifsB1 = await Notification.find({ recipientUserId: studentUserB1._id })
      .byTenant(w.B._id)
      .lean();
    assert.equal(notifsB1.length, 0);
  });

  it('blocks cross-tenant access to quiz listing, details, attempt start, and analytics', async () => {
    await http.post(`/api/quizzes/${quizBatchA._id}/publish`, { as: w.ownerA });

    const bList = await http.get('/api/quizzes', { as: studentUserB1 });
    assert.equal(bList.status, 200);
    assert.equal(bList.body.data.items.some((q) => String(q._id) === String(quizBatchA._id)), false);

    const bGet = await http.get(`/api/quizzes/${quizBatchA._id}`, { as: studentUserB1 });
    assert.equal(bGet.status, 404);

    const bStart = await http.post(`/api/quizzes/${quizBatchA._id}/start`, { as: studentUserB1, body: {} });
    assert.equal(bStart.status, 404);

    const bOwnerOverview = await http.get(`/api/quizzes/${quizBatchA._id}/overview`, { as: w.ownerB });
    assert.equal(bOwnerOverview.status, 404);
  });

  it('isolates student self-practice quizzes and attempts from other students in the same institute', async () => {
    const sp = await http.post('/api/quizzes/self-practice', {
      as: w.studentA1,
      body: {
        title: 'Aarav Private Practice',
        subjectId: String(subjectA._id),
        questionCount: 1,
        durationMinutes: 10,
      },
    });
    assert.equal(sp.status, 201);
    const spQuizId = sp.body.data.quiz._id;

    const startA1 = await http.post(`/api/quizzes/${spQuizId}/start`, { as: w.studentA1, body: {} });
    assert.equal(startA1.status, 201);
    const attemptId = startA1.body.data.attempt._id;

    // Student A2 cannot view, start, or fetch attempt of Student A1's self-practice quiz
    const a2Get = await http.get(`/api/quizzes/${spQuizId}`, { as: studentUserA2 });
    assert.equal(a2Get.status, 404);

    const a2Start = await http.post(`/api/quizzes/${spQuizId}/start`, { as: studentUserA2, body: {} });
    assert.equal(a2Start.status, 404);

    const a2Attempt = await http.get(`/api/quizzes/${spQuizId}/attempts/${attemptId}/result`, { as: studentUserA2 });
    assert.equal(a2Attempt.status, 404);

    const a2List = await http.get('/api/quizzes?isSelfPractice=true', { as: studentUserA2 });
    assert.equal(a2List.status, 200);
    assert.equal(a2List.body.data.items.some((q) => String(q._id) === String(spQuizId)), false);
  });

  it('never leaks answer keys, explanations, or correct flags before submit and sets Cache-Control: no-store', async () => {
    await http.post(`/api/quizzes/${quizBatchA._id}/publish`, { as: w.ownerA });

    const detailRes = await http.get(`/api/quizzes/${quizBatchA._id}?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(detailRes.status, 200);
    assert.match(String(detailRes.headers.get('cache-control') || ''), /no-store/i);
    assert.equal(JSON.stringify(detailRes.body).includes('SUPER_SECRET_SOLUTION_TOKEN_3209'), false);
    assert.equal(detailRes.body.data.quiz.questions[0].snapshotAnswerKey, undefined);

    const startRes = await http.post(`/api/quizzes/${quizBatchA._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(startRes.status, 201);
    const serialized = JSON.stringify(startRes.body);
    assert.equal(serialized.includes('SUPER_SECRET_SOLUTION_TOKEN_3209'), false);
    assert.equal(serialized.includes('correctOptionIds'), false);
    assert.equal(startRes.body.data.questions[0].snapshotAnswerKey, undefined);
  });

  it('prevents concurrent duplicate QuizAttempt creation under race on attemptLimit=1', async () => {
    await http.post(`/api/quizzes/${quizBatchA._id}/publish`, { as: w.ownerA });

    const [r1, r2] = await Promise.all([
      http.post(`/api/quizzes/${quizBatchA._id}/start`, { as: w.studentA1, body: {} }),
      http.post(`/api/quizzes/${quizBatchA._id}/start`, { as: w.studentA1, body: {} }),
    ]);

    assert.ok([200, 201, 409].includes(r1.status));
    assert.ok([200, 201, 409].includes(r2.status));

    const dbCount = await QuizAttempt.countDocuments({
      quizId: quizBatchA._id,
      studentId: stuA1._id,
    }).byTenant(w.A._id);
    assert.equal(dbCount, 1);

    if ([200, 201].includes(r1.status) && [200, 201].includes(r2.status)) {
      assert.equal(r1.body.data.attempt._id, r2.body.data.attempt._id);
    }
  });

  it('rejects response saves and auto-submits once expiresAt has elapsed (timer integrity)', async () => {
    await http.post(`/api/quizzes/${quizBatchA._id}/publish`, { as: w.ownerA });

    const startRes = await http.post(`/api/quizzes/${quizBatchA._id}/start`, { as: w.studentA1, body: {} });
    assert.equal(startRes.status, 201);
    const attemptId = startRes.body.data.attempt._id;
    const maskedOptId = startRes.body.data.questions[0].options[0].optionId;

    // Simulate elapsed timer at DB clock level (expiresAt is schema-immutable)
    await QuizAttempt.collection.updateOne(
      { _id: QuizAttempt.base.Types.ObjectId.createFromHexString(attemptId) },
      { $set: { expiresAt: new Date(Date.now() - 20_000) } }
    );

    const lateSave = await http.put(`/api/quizzes/${quizBatchA._id}/attempts/${attemptId}/responses`, {
      as: w.studentA1,
      body: {
        questionId: String(qSecret._id),
        response: { selectedOptionIds: [maskedOptId] },
      },
    });
    assert.equal(lateSave.status, 409);

    const afterAttempt = await QuizAttempt.findById(attemptId).byTenant(w.A._id).lean();
    assert.equal(afterAttempt.status, 'auto_submitted');
  });

  it('rejects dangerous XSS markup and strips control characters while preserving math expressions', async () => {
    const blockedScript = await http.post('/api/quizzes', {
      as: w.ownerA,
      body: {
        title: '<script>alert(1)</script>Malicious Title',
        description: '<img src=x onerror=alert(2)>Body',
        quizType: 'practice',
        visibility: 'institute_wide',
      },
    });
    assert.equal(blockedScript.status, 400);

    const blockedUri = await http.post('/api/quizzes', {
      as: w.ownerA,
      body: {
        title: 'Click javascript:alert(1)',
        description: 'Plain text',
        quizType: 'practice',
        visibility: 'institute_wide',
      },
    });
    assert.equal(blockedUri.status, 400);

    const safeMath = await http.post('/api/quizzes', {
      as: w.ownerA,
      body: {
        title: '\u0007Inequalities f(x) < 10\u0000',
        description: '\u0008Clean math text',
        quizType: 'practice',
        visibility: 'institute_wide',
      },
    });
    assert.equal(safeMath.status, 201);
    const quiz = safeMath.body.data.quiz;
    assert.equal(quiz.title, 'Inequalities f(x) < 10');
    assert.equal(quiz.description, 'Clean math text');
  });
});
