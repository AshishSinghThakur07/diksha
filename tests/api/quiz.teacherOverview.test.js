// tests/api/quiz.teacherOverview.test.js
// Module 32 Sprint 07 — Teacher Participation Overview, Score Distributions & Question-Level Accuracy Analytics.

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
let stuA1;
let stuA2;
let stuA2User;
let q1;
let q2;
let quiz;

describe('Module 32 Sprint 07 — Teacher Quiz Overview & Analytics API', () => {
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

    const [subj, s1, s2, u2] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO3207', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3207A',
        firstName: 'Ananya',
        lastName: 'Das',
        email: 'ananya3207@test.local',
        phone: '9876503271',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3207B',
        firstName: 'Kabir',
        lastName: 'Roy',
        email: 'kabir3207@test.local',
        phone: '9876503272',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
    ]);

    stuA1 = s1;
    stuA2 = s2;
    stuA2User = u2;
    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } }),
      User.updateOne({ _id: stuA2User._id }, { $set: { linkedStudentId: stuA2._id } }),
    ]);

    const tRec = await Tutor.create({
      instituteId: w.A._id,
      linkedUserId: w.tutorA1._id,
      tutorCode: 'TUT-3207',
      firstName: 'Tutor',
      lastName: 'Bio',
      email: 'tutorbio3207@test.local',
      phone: '9876503273',
      status: 'active',
      createdBy: w.ownerA._id,
    });
    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tRec._id,
      branchId: w.a1._id,
      isPrimary: true,
      status: 'active',
      createdBy: w.ownerA._id,
    });
    const batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Bio Batch',
      batchCode: 'BIO-B3207',
      tutors: [{ tutorId: tRec._id }],
      students: [{ studentId: stuA1._id }, { studentId: stuA2._id }],
      createdBy: w.ownerA._id,
    });

    q1 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subj._id),
          questionType: 'true_false',
          questionText: 'Mitochondria is powerhouse of the cell.',
          options: [{ optionId: 't', text: 'True' }, { optionId: 'f', text: 'False' }],
          answerKey: { correctOptionIds: ['t'] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;

    q2 = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subj._id),
          questionType: 'single_choice',
          questionText: 'Site of photosynthesis?',
          options: [{ optionId: 'a', text: 'Chloroplast' }, { optionId: 'b', text: 'Ribosome' }],
          answerKey: { correctOptionIds: ['a'] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;

    const draft = (
      await http.post('/api/quizzes', {
        as: w.tutorA1,
        body: {
          title: 'Cell Biology Check',
          branchId: String(w.a1._id),
          visibility: 'batch_restricted',
          batchIds: [String(batch._id)],
          passingMarks: 3,
          scoringPolicy: 'no_negative',
          randomizeOptions: false,
        },
      })
    ).body.data.quiz;
    await http.post(`/api/quizzes/${draft._id}/questions`, {
      as: w.tutorA1,
      body: { items: [{ questionId: q1._id }, { questionId: q2._id }] },
    });
    quiz = (await http.post(`/api/quizzes/${draft._id}/publish`, { as: w.tutorA1 })).body.data.quiz;
  });

  it('aggregates participation metrics, score distributions, and per-question accuracy for staff while blocking unauthorized callers', async () => {
    // Student 1 scores 4/4 (100%, pass)
    const st1 = await http.post(`/api/quizzes/${quiz._id}/start`, { as: w.studentA1, body: {} });
    const q1Del1 = st1.body.data.questions.find((q) => String(q.questionId) === String(q1._id));
    const q2Del1 = st1.body.data.questions.find((q) => String(q.questionId) === String(q2._id));
    await http.post(`/api/quizzes/${quiz._id}/attempts/${st1.body.data.attempt._id}/submit`, {
      as: w.studentA1,
      body: {
        responses: [
          { questionId: String(q1._id), response: { selectedOptionIds: [q1Del1.options.find((o) => o.text === 'True').optionId] } },
          { questionId: String(q2._id), response: { selectedOptionIds: [q2Del1.options.find((o) => o.text === 'Chloroplast').optionId] } },
        ],
      },
    });

    // Student 2 scores 2/4 (50%, fail since passingMarks=3)
    const st2 = await http.post(`/api/quizzes/${quiz._id}/start`, { as: stuA2User, body: {} });
    const q1Del2 = st2.body.data.questions.find((q) => String(q.questionId) === String(q1._id));
    const q2Del2 = st2.body.data.questions.find((q) => String(q.questionId) === String(q2._id));
    await http.post(`/api/quizzes/${quiz._id}/attempts/${st2.body.data.attempt._id}/submit`, {
      as: stuA2User,
      body: {
        responses: [
          { questionId: String(q1._id), response: { selectedOptionIds: [q1Del2.options.find((o) => o.text === 'True').optionId] } },
          { questionId: String(q2._id), response: { selectedOptionIds: [q2Del2.options.find((o) => o.text === 'Ribosome').optionId] } },
        ],
      },
    });

    const ov = await http.get(`/api/quizzes/${quiz._id}/overview`, { as: w.tutorA1 });
    assert.equal(ov.status, 200, JSON.stringify(ov.body));
    const data = ov.body.data;
    assert.equal(data.participation.totalAttempts, 2);
    assert.equal(data.participation.completedAttempts, 2);
    assert.equal(data.participation.uniqueStudentsCount, 2);
    assert.equal(data.participation.passCount, 1);
    assert.equal(data.participation.passRate, 50);
    assert.equal(data.participation.averageScore, 3);
    assert.equal(data.participation.averagePercentage, 75);
    assert.equal(data.participation.highestPercentage, 100);
    assert.equal(data.participation.lowestPercentage, 50);

    const qa1 = data.questionAnalytics.find((x) => x.questionId === String(q1._id));
    const qa2 = data.questionAnalytics.find((x) => x.questionId === String(q2._id));
    assert.equal(qa1.accuracyRate, 100);
    assert.equal(qa2.accuracyRate, 50);
    assert.equal(data.attempts.length, 2);
    assert.ok(data.attempts.some((a) => a.studentName === 'Ananya Das'));

    // Security checks: student rejected (403), cross-tenant blocked (404)
    assert.equal((await http.get(`/api/quizzes/${quiz._id}/overview`, { as: w.studentA1 })).status, 403);
    assert.equal((await http.get(`/api/quizzes/${quiz._id}/overview`, { as: w.ownerB })).status, 404);
  });
});
