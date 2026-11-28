// tests/api/quiz.crud.test.js
// Module 32 Sprint 03 — Quiz CRUD, Lifecycle Transitions, Reference Validation & RBAC/Tenant Isolation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Question = src('models/Question');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Student = src('models/Student');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let subjectBio;
let batchA1;
let stuDoc;
let tutorProfile;
let qDoc;

describe('Module 32 Sprint 03 — Quiz CRUD, Lifecycle & Access Boundaries', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Question, Quiz, QuizAttempt, Student, Subject, Tutor, TutorBranchAssignment, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectBio, stuDoc, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Botany', subjectCode: 'BOT3203', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3203',
        firstName: 'Tanya',
        lastName: 'Das',
        email: 'tanya3203@test.local',
        phone: '9876503203',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-3203',
        firstName: 'Ramesh',
        lastName: 'Varma',
        email: 'ramesh3203@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuDoc._id } }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutorProfile._id,
        branchId: w.a1._id,
        assignedBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Quiz Batch A1',
      batchCode: 'QB-3203',
      students: [{ studentId: stuDoc._id, enrolledBy: w.ownerA._id }],
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    qDoc = (
      await http.post('/api/questions', {
        as: w.tutorA1,
        body: {
          subjectId: String(subjectBio._id),
          questionType: 'single_choice',
          questionText: 'Plant pigment capturing sunlight?',
          options: [{ optionId: 'c1', text: 'Chlorophyll' }, { optionId: 'c2', text: 'Hemoglobin' }],
          answerKey: { correctOptionIds: ['c1'] },
          explanation: 'Chlorophyll a absorbs light.',
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;
  });

  it('creates, updates, blocks empty publish, publishes, closes, and archives quizzes cleanly with strict RBAC', async () => {
    // Student cannot create staff quiz
    const stuForbidden = await http.post('/api/quizzes', {
      as: w.studentA1,
      body: { title: 'Student Hack Quiz' },
    });
    assert.equal(stuForbidden.status, 403);

    // Tutor cannot assign batch in another branch / unassigned batch
    const otherBatch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Unassigned Batch',
      batchCode: 'UB-3203',
      createdBy: w.ownerA._id,
    });
    const wrongBatch = await http.post('/api/quizzes', {
      as: w.tutorA1,
      body: { title: 'Unauthorized Batch Quiz', batchIds: [String(otherBatch._id)] },
    });
    assert.equal(wrongBatch.status, 403);

    // Tutor creates valid quiz
    const createRes = await http.post('/api/quizzes', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectBio._id),
        batchIds: [String(batchA1._id)],
        title: 'Photosynthesis Topic Revision',
        quizType: 'topic_revision',
        topics: ['Light Reaction'],
        durationMinutes: 15,
        attemptLimit: 3,
      },
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const quizId = createRes.body.data.quiz._id;

    // Empty publish rejected cleanly
    const emptyPub = await http.post(`/api/quizzes/${quizId}/publish`, { as: w.tutorA1, body: {} });
    assert.equal(emptyPub.status, 400);
    assert.equal(emptyPub.body.code, 'EMPTY_QUIZ');

    // Update quiz metadata
    const upd = await http.patch(`/api/quizzes/${quizId}`, {
      as: w.tutorA1,
      body: { title: 'Photosynthesis Deep Revision', attemptLimit: 5 },
    });
    assert.equal(upd.status, 200);
    assert.equal(upd.body.data.quiz.attemptLimit, 5);

    // Draft hidden from student
    assert.equal((await http.get(`/api/quizzes/${quizId}`, { as: w.studentA1 })).status, 404);

    // Attach snapshot question & publish
    await Quiz.updateOne(
      { _id: quizId },
      {
        $set: {
          questions: [
            {
              questionId: qDoc._id,
              questionVersion: 1,
              order: 1,
              questionType: qDoc.questionType,
              marks: qDoc.marks,
              negativeMarks: 0,
              questionSnapshot: { questionText: qDoc.questionText, options: qDoc.options },
              snapshotAnswerKey: { correctOptionIds: ['c1'] },
              snapshotExplanation: 'Chlorophyll a absorbs light.',
            },
          ],
          questionCount: 1,
          totalMarks: 2,
        },
      }
    ).byTenant(w.A._id);

    const pub = await http.post(`/api/quizzes/${quizId}/publish`, { as: w.tutorA1, body: {} });
    assert.equal(pub.status, 200);
    assert.equal(pub.body.data.quiz.status, 'active');

    // Student reads quiz metadata cleanly WITHOUT secret answer keys even with ?includeAnswerKey=true
    const stuGet = await http.get(`/api/quizzes/${quizId}?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(stuGet.status, 200);
    assert.equal(stuGet.body.data.quiz.questions[0].snapshotAnswerKey, undefined);
    assert.equal(stuGet.body.data.quiz.questions[0].snapshotExplanation, undefined);

    // Out-of-branch adminA2 & cross-tenant ownerB receive 404
    assert.equal((await http.get(`/api/quizzes/${quizId}`, { as: w.adminA2 })).status, 404);
    assert.equal((await http.get(`/api/quizzes/${quizId}`, { as: w.ownerB })).status, 404);

    // Close & archive transitions work cleanly
    assert.equal((await http.post(`/api/quizzes/${quizId}/close`, { as: w.tutorA1, body: {} })).body.data.quiz.status, 'closed');
    assert.equal((await http.post(`/api/quizzes/${quizId}/archive`, { as: w.ownerA, body: {} })).body.data.quiz.status, 'archived');

    // Inactive tutor user outside institute blocked via f.createUser check
    const outsider = await f.createUser(w.B._id, 'teacher');
    assert.equal((await http.get(`/api/quizzes/${quizId}`, { as: outsider })).status, 404);
  });
});
