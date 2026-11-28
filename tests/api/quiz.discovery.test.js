// tests/api/quiz.discovery.test.js
// Module 32 Sprint 05 — Student & Parent Quiz Discovery, Eligibility Windows & Detail Endpoints.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const Quiz = src('models/Quiz');
const QuizAttempt = src('models/QuizAttempt');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let stuA1;
let stuA2;
let stuA2User;
let parentA;
let qBank;
let quizEnrolled;
let quizUnenrolledBatch;
let quizScheduled;
let quizClosed;
let quizDraft;
let quizOtherSelfPractice;
let quizOtherTenant;

describe('Module 32 Sprint 05 — Quiz Discovery & Details API', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Parent,
      Question,
      Quiz,
      QuizAttempt,
      Student,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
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

    const [subj, s1, s2, u2, uParent] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY3205', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3205A',
        firstName: 'Kavya',
        lastName: 'Rao',
        email: 'kavya3205@test.local',
        phone: '9876503251',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        admissionNumber: 'STU-3205B',
        firstName: 'Dev',
        lastName: 'Mehta',
        email: 'dev3205@test.local',
        phone: '9876503252',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
      f.createUser(w.A._id, 'parent'),
    ]);

    stuA1 = s1;
    stuA2 = s2;
    stuA2User = u2;
    parentA = uParent;

    const batchEnrolled = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Morning Physics',
      batchCode: 'PHY-M3205',
      students: [{ studentId: stuA1._id, status: 'active' }],
      createdBy: w.ownerA._id,
    });
    const batchOther = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Evening Physics',
      batchCode: 'PHY-E3205',
      students: [{ studentId: stuA2._id, status: 'active' }],
      createdBy: w.ownerA._id,
    });

    const parentDoc = await Parent.create({
      instituteId: w.A._id,
      linkedUserId: parentA._id,
      firstName: 'Parent',
      lastName: 'Rao',
      email: 'parent3205@test.local',
      phone: '9876503259',
      createdBy: w.ownerA._id,
    });
    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stuA1._id } }),
      User.updateOne({ _id: stuA2User._id }, { $set: { linkedStudentId: stuA2._id } }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: stuA1._id,
        parentId: parentDoc._id,
        relationshipType: 'MOTHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    qBank = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subj._id),
          chapterNumber: 1,
          topic: 'Kinematics',
          questionType: 'single_choice',
          questionText: 'SI unit of acceleration?',
          options: [{ optionId: '1', text: 'm/s^2' }, { optionId: '2', text: 'm/s' }],
          answerKey: { correctOptionIds: ['1'] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;

    const snapItem = {
      questionId: qBank._id,
      questionVersion: 1,
      order: 1,
      questionType: 'single_choice',
      marks: 2,
      negativeMarks: 0,
      questionSnapshot: { questionText: 'SI unit of acceleration?', options: [{ optionId: '1', text: 'm/s^2' }] },
      snapshotAnswerKey: { correctOptionIds: ['1'] },
      snapshotExplanation: 'Secret key',
    };

    const now = Date.now();
    [quizEnrolled, quizUnenrolledBatch, quizScheduled, quizClosed, quizDraft, quizOtherSelfPractice, quizOtherTenant] =
      await Promise.all([
        Quiz.create({
          instituteId: w.A._id,
          branchId: w.a1._id,
          title: 'Active Enrolled Quiz',
          visibility: 'batch_restricted',
          batchIds: [batchEnrolled._id],
          attemptLimit: 3,
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'active',
          createdBy: w.ownerA._id,
        }),
        Quiz.create({
          instituteId: w.A._id,
          branchId: w.a2._id,
          title: 'Unenrolled Batch Quiz',
          visibility: 'batch_restricted',
          batchIds: [batchOther._id],
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'active',
          createdBy: w.ownerA._id,
        }),
        Quiz.create({
          instituteId: w.A._id,
          title: 'Upcoming Institute Quiz',
          visibility: 'institute_wide',
          startsAt: new Date(now + 3600000),
          endsAt: new Date(now + 7200000),
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'published',
          createdBy: w.ownerA._id,
        }),
        Quiz.create({
          instituteId: w.A._id,
          title: 'Past Closed Quiz',
          visibility: 'institute_wide',
          startsAt: new Date(now - 7200000),
          endsAt: new Date(now - 3600000),
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'closed',
          createdBy: w.ownerA._id,
        }),
        Quiz.create({
          instituteId: w.A._id,
          title: 'Unpublished Draft Quiz',
          visibility: 'institute_wide',
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'draft',
          createdBy: w.ownerA._id,
        }),
        Quiz.create({
          instituteId: w.A._id,
          title: 'Peer Self Practice',
          quizType: 'self_practice',
          isSelfPractice: true,
          ownerStudentId: stuA2._id,
          visibility: 'self_only',
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'active',
          createdBy: stuA2User._id,
        }),
        Quiz.create({
          instituteId: w.B._id,
          title: 'Other Tenant Quiz',
          visibility: 'institute_wide',
          questions: [snapItem],
          questionCount: 1,
          totalMarks: 2,
          status: 'active',
          createdBy: w.ownerB._id,
        }),
      ]);
  });

  it('discovers only scoped quizzes, exposes safe eligibility states without questions/keys, and scopes parent access', async () => {
    const res = await http.get('/api/quizzes/available', { as: w.studentA1 });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const ids = new Set(res.body.data.items.map((i) => String(i._id)));

    assert.equal(ids.has(String(quizEnrolled._id)), true);
    assert.equal(ids.has(String(quizScheduled._id)), true);
    assert.equal(ids.has(String(quizClosed._id)), true);

    assert.equal(ids.has(String(quizUnenrolledBatch._id)), false);
    assert.equal(ids.has(String(quizDraft._id)), false);
    assert.equal(ids.has(String(quizOtherSelfPractice._id)), false);
    assert.equal(ids.has(String(quizOtherTenant._id)), false);

    // Must not expose questions or answer keys pre-attempt
    for (const item of res.body.data.items) {
      assert.equal(item.questions, undefined);
      assert.equal(item.snapshotAnswerKey, undefined);
    }

    const byId = new Map(res.body.data.items.map((i) => [String(i._id), i]));
    assert.equal(byId.get(String(quizEnrolled._id)).eligibility.reasonCode, 'ELIGIBLE');
    assert.equal(byId.get(String(quizEnrolled._id)).eligibility.canStart, true);
    assert.equal(byId.get(String(quizEnrolled._id)).eligibility.attemptsRemaining, 3);
    assert.equal(byId.get(String(quizScheduled._id)).eligibility.reasonCode, 'QUIZ_NOT_STARTED');
    assert.equal(byId.get(String(quizClosed._id)).eligibility.reasonCode, 'QUIZ_CLOSED');

    // Details endpoint enforces visibility and never exposes questions/keys
    const det = await http.get(`/api/quizzes/${quizEnrolled._id}/details`, { as: w.studentA1 });
    assert.equal(det.status, 200);
    assert.equal(det.body.data.quiz.questions, undefined);
    assert.equal(det.body.data.eligibility.reasonCode, 'ELIGIBLE');

    assert.equal((await http.get(`/api/quizzes/${quizUnenrolledBatch._id}/details`, { as: w.studentA1 })).status, 404);
    assert.equal((await http.get(`/api/quizzes/${quizOtherTenant._id}/details`, { as: w.studentA1 })).status, 404);

    // Parent access: allowed for linked child, blocked (403) for unlinked student
    const pRes = await http.get(`/api/quizzes/available?studentId=${stuA1._id}`, { as: parentA });
    assert.equal(pRes.status, 200);
    assert.equal(pRes.body.data.items.some((i) => String(i._id) === String(quizEnrolled._id)), true);

    const pUnlinked = await http.get(`/api/quizzes/available?studentId=${stuA2._id}`, { as: parentA });
    assert.equal(pUnlinked.status, 403);

    // Staff calling student discovery route is rejected cleanly
    assert.equal((await http.get('/api/quizzes/available', { as: w.tutorA1 })).status, 403);
  });
});
