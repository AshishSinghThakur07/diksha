// tests/api/question.crud.test.js
// Module 26 Sprint 03 — Question CRUD, Type Validation, Idempotency, Concurrency, Versioning, RBAC & Tenant Isolation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const Question = src('models/Question');
const QuestionBank = src('models/QuestionBank');
const QuestionBankItem = src('models/QuestionBankItem');
const QuestionVersion = src('models/QuestionVersion');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let sessionA;
let courseA;
let subjectA;
let tutorProfile;

describe('Module 26 Sprint 03 — Question CRUD & Lifecycle APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Course,
      CourseSubject,
      Question,
      QuestionBank,
      QuestionBankItem,
      QuestionVersion,
      Subject,
      Tutor,
      TutorBranchAssignment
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

    [sessionA, courseA, subjectA, tutorProfile] = await Promise.all([
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27',
        sessionCode: '2026-27',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T00:00:00.000Z'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
      Course.create({ instituteId: w.A._id, name: 'JEE Foundation', courseCode: 'JEEF', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2601',
        firstName: 'Kavita',
        lastName: 'Rao',
        email: 'kavita@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: courseA._id,
      subjectId: subjectA._id,
      order: 1,
      createdBy: w.ownerA._id,
    });
    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });
  });

  it('serves scoped metadata and enforces strict role gates', async () => {
    const tutorMeta = await http.get('/api/questions/meta', { as: w.tutorA1 });
    assert.equal(tutorMeta.status, 200, JSON.stringify(tutorMeta.body));
    assert.equal(tutorMeta.body.data.branches.length, 1);
    assert.equal(String(tutorMeta.body.data.branches[0]._id), String(w.a1._id));
    assert.ok(tutorMeta.body.data.questionTypes.length >= 7);
    assert.ok(['single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'subjective'].every((t) => tutorMeta.body.data.questionTypes.includes(t)));
    assert.equal(tutorMeta.body.data.subjects.length, 1);

    const ownerMeta = await http.get('/api/questions/meta', { as: w.ownerA });
    assert.equal(ownerMeta.status, 200);
    assert.equal(ownerMeta.body.data.branches.length, 3);

    for (const deniedActor of [w.studentA1, w.parentA1, w.superAdmin, w.adminNoBranch]) {
      const res = await http.get('/api/questions/meta', { as: deniedActor });
      assert.equal(res.status, 403, `Expected 403 for role ${deniedActor.role}, got ${res.status}`);
    }
  });

  it('creates all 7 supported question types with proper evaluation methods and validation', async () => {
    const baseScope = {
      branchId: String(w.a1._id),
      academicSessionId: String(sessionA._id),
      courseId: String(courseA._id),
      subjectId: String(subjectA._id),
      chapterNumber: 2,
      chapterTitle: 'Kinematics',
      topic: 'Projectile Motion',
    };

    // 1. Single Choice
    const q1 = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        ...baseScope,
        questionType: 'single_choice',
        questionText: 'What is the SI unit of acceleration?',
        options: [
          { optionId: 'a', text: 'm/s' },
          { optionId: 'b', text: 'm/s^2' },
          { optionId: 'c', text: 'N' },
        ],
        answerKey: { correctOptionIds: ['b'] },
        explanation: 'Acceleration is rate of change of velocity: m/s divided by s.',
        difficulty: 'easy',
        marks: 4,
        negativeMarks: 1,
        tags: ['SI-Units', 'Kinematics'],
      },
    });
    assert.equal(q1.status, 201, JSON.stringify(q1.body));
    assert.equal(q1.body.data.question.evaluationMethod, 'auto');
    assert.equal(q1.body.data.question.version, 1);
    assert.deepEqual(q1.body.data.question.answerKey.correctOptionIds, ['b']);
    assert.deepEqual(q1.body.data.question.tags, ['si-units', 'kinematics']);

    // 2. Multiple Choice
    const q2 = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        ...baseScope,
        questionType: 'multiple_choice',
        questionText: 'Which quantities are vectors?',
        options: [
          { optionId: 'opt_1', text: 'Velocity' },
          { optionId: 'opt_2', text: 'Speed' },
          { optionId: 'opt_3', text: 'Acceleration' },
        ],
        answerKey: { correctOptionIds: ['opt_1', 'opt_3'] },
        partialMarkingAllowed: true,
        marks: 4,
        negativeMarks: 1,
      },
    });
    assert.equal(q2.status, 201, JSON.stringify(q2.body));
    assert.equal(q2.body.data.question.evaluationMethod, 'auto');
    assert.equal(q2.body.data.question.partialMarkingAllowed, true);

    // 3. True/False (options auto-filled when omitted)
    const q3 = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'true_false',
        questionText: 'Displacement can be zero even if distance is non-zero.',
        answerKey: { correctOptionIds: ['opt_true'] },
        marks: 1,
      },
    });
    assert.equal(q3.status, 201, JSON.stringify(q3.body));
    assert.equal(q3.body.data.question.options.length, 2);
    assert.equal(q3.body.data.question.evaluationMethod, 'auto');

    // 4. Fill in the Blanks
    const q4 = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'fill_blank',
        questionText: 'The acceleration due to gravity on Earth is approximately ___ m/s^2.',
        typeConfig: { blankCount: 1 },
        answerKey: { acceptedAnswers: ['9.8', '9.81'], caseSensitive: false, trimWhitespace: true },
        marks: 2,
      },
    });
    assert.equal(q4.status, 201, JSON.stringify(q4.body));
    assert.equal(q4.body.data.question.evaluationMethod, 'auto');

    // 5a. Short Answer with acceptedAnswers -> hybrid
    const q5a = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'short_answer',
        questionText: 'Name the SI unit of force.',
        answerKey: { acceptedAnswers: ['Newton', 'N'], sampleAnswer: 'Newton (N)' },
        marks: 2,
      },
    });
    assert.equal(q5a.status, 201, JSON.stringify(q5a.body));
    assert.equal(q5a.body.data.question.evaluationMethod, 'hybrid');

    // 5b. Short Answer without acceptedAnswers -> manual
    const q5b = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'short_answer',
        questionText: 'Explain why passengers jerk forward when a bus brakes suddenly.',
        answerKey: { rubric: 'Must mention inertia of motion and Newton first law.' },
        marks: 3,
      },
    });
    assert.equal(q5b.status, 201, JSON.stringify(q5b.body));
    assert.equal(q5b.body.data.question.evaluationMethod, 'manual');

    // 6. Long Answer
    const q6 = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'long_answer',
        questionText: 'Derive the three equations of uniformly accelerated motion graphically.',
        typeConfig: { minWordCount: 80, maxWordCount: 400 },
        answerKey: { rubric: '2 marks graph, 3 marks derivation of v=u+at, s=ut+0.5at^2, v^2=u^2+2as.' },
        marks: 5,
      },
    });
    assert.equal(q6.status, 201, JSON.stringify(q6.body));
    assert.equal(q6.body.data.question.evaluationMethod, 'manual');

    // 7. Subjective
    const q7 = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'subjective',
        questionText: 'Design an experiment to verify conservation of linear momentum using air-track gliders.',
        answerKey: { sampleAnswer: 'Use photogates before and after elastic collision.' },
        marks: 10,
      },
    });
    assert.equal(q7.status, 201, JSON.stringify(q7.body));
    assert.equal(q7.body.data.question.evaluationMethod, 'manual');

    const v1Count = await QuestionVersion.countDocuments({ questionId: q1.body.data.question._id }).byTenant(w.A._id);
    assert.equal(v1Count, 1);

    // Reject negativeMarks > marks
    const badMarks = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'true_false',
        questionText: 'Valid question prompt.',
        answerKey: { correctOptionIds: ['opt_true'] },
        marks: 1,
        negativeMarks: 2,
      },
    });
    assert.equal(badMarks.status, 400);

    // Reject invalid correctOptionIds
    const badOpt = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'Pick one option.',
        options: [{ text: 'Alpha' }, { text: 'Beta' }],
        answerKey: { correctOptionIds: ['opt_missing'] },
        marks: 1,
      },
    });
    assert.equal(badOpt.status, 400);

    // Reject fill_blank with no accepted answers
    const badBlank = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'fill_blank',
        questionText: 'Blank without key ___.',
        answerKey: {},
        marks: 1,
      },
    });
    assert.equal(badBlank.status, 400);

    // Reject mass assignment & XSS script injection
    const massAssign = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        instituteId: String(w.B._id),
        questionType: 'true_false',
        questionText: 'Mass assignment attempt.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(massAssign.status, 400);

    const xssAttempt = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'true_false',
        questionText: 'Safe? <script>alert(1)</script>',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(xssAttempt.status, 400);
  });

  it('handles idempotency, duplicate detection, optimistic concurrency, archive/restore, and tenant/RBAC isolation', async () => {
    // 1. Idempotent creation with clientRequestId
    const payload = {
      branchId: String(w.a1._id),
      subjectId: String(subjectA._id),
      questionType: 'single_choice',
      questionText: 'Which law defines inertia?',
      options: [
        { optionId: 'a', text: 'First Law' },
        { optionId: 'b', text: 'Second Law' },
      ],
      answerKey: { correctOptionIds: ['a'] },
      marks: 4,
      clientRequestId: 'q-idem-001',
    };

    const first = await http.post('/api/questions', { as: w.tutorA1, body: payload });
    assert.equal(first.status, 201);
    const qId = first.body.data.question._id;

    const retry = await http.post('/api/questions', { as: w.tutorA1, body: payload });
    assert.equal(retry.status, 200);
    assert.equal(retry.body.data.deduplicated, true);
    assert.equal(retry.body.data.question._id, qId);

    // 2. Duplicate detection without allowDuplicate (whitespace/casing normalized)
    const dupConflict = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'which law   defines inertia?',
        options: [
          { optionId: 'x', text: 'second law' },
          { optionId: 'y', text: 'first law' },
        ],
        answerKey: { correctOptionIds: ['y'] },
        marks: 4,
      },
    });
    assert.equal(dupConflict.status, 409);
    assert.equal(dupConflict.body.code, 'DUPLICATE_QUESTION');

    // Explicitly allowed duplicate succeeds
    const dupAllowed = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'which law   defines inertia?',
        options: [
          { optionId: 'x', text: 'second law' },
          { optionId: 'y', text: 'first law' },
        ],
        answerKey: { correctOptionIds: ['y'] },
        marks: 4,
        allowDuplicate: true,
      },
    });
    assert.equal(dupAllowed.status, 201);

    // 3. List endpoint strips answerKey/explanation by default, reveals when requested by authorized actor
    const listHidden = await http.get('/api/questions', { as: w.tutorA1 });
    assert.equal(listHidden.status, 200);
    assert.equal(listHidden.body.data.questions.length, 1); // tutor does not see ownerA's draft!
    assert.equal(listHidden.body.data.questions[0].answerKey, undefined);
    assert.equal(listHidden.body.data.questions[0].explanation, undefined);

    const listWithKey = await http.get('/api/questions?includeAnswerKey=true', { as: w.tutorA1 });
    assert.equal(listWithKey.status, 200);
    assert.deepEqual(listWithKey.body.data.questions[0].answerKey.correctOptionIds, ['a']);

    // 4. Optimistic concurrency + version bump on PATCH
    const v1UpdatedAt = first.body.data.question.updatedAt;
    const updOk = await http.patch(`/api/questions/${qId}`, {
      as: w.tutorA1,
      body: {
        questionText: 'Which of Newton laws defines inertia?',
        status: 'published',
        expectedUpdatedAt: v1UpdatedAt,
        changeNote: 'Clarified wording and published',
      },
    });
    assert.equal(updOk.status, 200, JSON.stringify(updOk.body));
    assert.equal(updOk.body.data.question.version, 2);
    assert.equal(updOk.body.data.question.status, 'published');

    const stalePatch = await http.patch(`/api/questions/${qId}`, {
      as: w.tutorA1,
      body: {
        marks: 8,
        expectedUpdatedAt: v1UpdatedAt,
      },
    });
    assert.equal(stalePatch.status, 409);
    assert.equal(stalePatch.body.code, 'CONCURRENT_MODIFICATION');

    // 5. Archive & Restore lifecycle + edit guard while archived
    const archRes = await http.post(`/api/questions/${qId}/archive`, { as: w.tutorA1, body: {} });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.question.status, 'archived');
    assert.equal(archRes.body.data.question.version, 3);

    const editArchived = await http.patch(`/api/questions/${qId}`, {
      as: w.tutorA1,
      body: { marks: 5 },
    });
    assert.equal(editArchived.status, 400);
    assert.equal(editArchived.body.code, 'QUESTION_ARCHIVED');

    const restRes = await http.post(`/api/questions/${qId}/restore`, { as: w.tutorA1, body: {} });
    assert.equal(restRes.status, 200);
    assert.equal(restRes.body.data.question.status, 'draft');
    assert.equal(restRes.body.data.question.version, 4);

    const doubleRestore = await http.post(`/api/questions/${qId}/restore`, { as: w.tutorA1, body: {} });
    assert.equal(doubleRestore.status, 400);

    // Confirm all 4 versions persisted immutably
    const versions = await QuestionVersion.find({ questionId: qId }).byTenant(w.A._id).sort({ version: 1 }).lean();
    assert.deepEqual(
      versions.map((v) => `${v.version}:${v.changeType}`),
      ['1:created', '2:updated', '3:archived', '4:restored']
    );

    // 6. RBAC & Tenant Isolation checks
    const unassignedBranchCreate = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a2._id),
        questionType: 'true_false',
        questionText: 'Tutor cannot post to branch a2.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(unassignedBranchCreate.status, 403);

    // Owner creates draft, tutor cannot view or mutate it
    const ownerDraft = await http.get(`/api/questions/${dupAllowed.body.data.question._id}`, { as: w.tutorA1 });
    assert.equal(ownerDraft.status, 404);

    // Publish ownerA's duplicate -> tutor CAN read it, CANNOT update or archive it
    const pubOwnerQ = await http.patch(`/api/questions/${dupAllowed.body.data.question._id}`, {
      as: w.ownerA,
      body: { status: 'published' },
    });
    assert.equal(pubOwnerQ.status, 200);

    const tutorReadPub = await http.get(`/api/questions/${dupAllowed.body.data.question._id}`, { as: w.tutorA1 });
    assert.equal(tutorReadPub.status, 200);

    const tutorEditOther = await http.patch(`/api/questions/${dupAllowed.body.data.question._id}`, {
      as: w.tutorA1,
      body: { marks: 10 },
    });
    assert.equal(tutorEditOther.status, 403);

    // Student / Parent / SuperAdmin strictly forbidden
    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      const g = await http.get(`/api/questions/${qId}`, { as: actor });
      assert.equal(g.status, 403);
      const l = await http.get('/api/questions', { as: actor });
      assert.equal(l.status, 403);
      const p = await http.post('/api/questions', {
        as: actor,
        body: {
          questionType: 'true_false',
          questionText: 'Unauthorized question.',
          answerKey: { correctOptionIds: ['opt_true'] },
        },
      });
      assert.equal(p.status, 403);
    }

    // Institute B cannot view, list, update, or archive Institute A question
    const crossGet = await http.get(`/api/questions/${qId}`, { as: w.ownerB });
    assert.equal(crossGet.status, 404);
    const crossList = await http.get('/api/questions', { as: w.ownerB });
    assert.equal(crossList.status, 200);
    assert.equal(crossList.body.data.questions.length, 0);
    const crossPatch = await http.patch(`/api/questions/${qId}`, {
      as: w.ownerB,
      body: { marks: 99 },
    });
    assert.equal(crossPatch.status, 404);
  });
});
