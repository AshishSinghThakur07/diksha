// tests/api/question.academic-mapping.test.js
// Module 26 Sprint 04 — Academic Mapping (CourseSubject Syllabus, Branch/Session Integrity, Chapter/Topic/Tags) & Question Summary Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Branch = src('models/Branch');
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
let sessionNorth;
let courseA;
let courseB;
let subjectLinked;
let subjectUnlinked;
let subjectOtherTenant;
let tutorProfile;

describe('Module 26 Sprint 04 — Academic Mapping & Question Summary APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Branch,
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

    [sessionA, sessionNorth, courseA, courseB, subjectLinked, subjectUnlinked, subjectOtherTenant, tutorProfile] = await Promise.all([
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27 Main',
        sessionCode: '2026-27-M',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T00:00:00.000Z'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
      AcademicSession.create({
        instituteId: w.A._id,
        branchId: w.a2._id,
        name: '2026-27 North',
        sessionCode: '2026-27-N',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T00:00:00.000Z'),
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Course.create({ instituteId: w.A._id, name: 'NEET Target', courseCode: 'NEET', createdBy: w.ownerA._id }),
      Course.create({ instituteId: w.A._id, name: 'Foundation Class 10', courseCode: 'FND10', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Chemistry', subjectCode: 'CHEM', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'History', subjectCode: 'HIST', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.B._id, name: 'Chemistry B', subjectCode: 'CHEMB', createdBy: w.ownerB._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2604',
        firstName: 'Arjun',
        lastName: 'Verma',
        email: 'arjun@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: courseA._id,
      subjectId: subjectLinked._id,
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

  it('validates CourseSubject syllabus, academic sessions, branch status, tags, and cross-tenant references', async () => {
    const meta = await http.get('/api/questions/meta', { as: w.ownerA });
    assert.equal(meta.status, 200);
    assert.equal(meta.body.data.courseSubjects.length, 1);
    assert.equal(String(meta.body.data.courseSubjects[0].courseId), String(courseA._id));
    assert.equal(String(meta.body.data.courseSubjects[0].subjectId), String(subjectLinked._id));

    // Unlinked (courseA, subjectUnlinked) fails CourseSubject check
    const unlinkedRes = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        courseId: String(courseA._id),
        subjectId: String(subjectUnlinked._id),
        questionType: 'true_false',
        questionText: 'Unlinked syllabus combination test.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(unlinkedRes.status, 400);
    assert.equal(unlinkedRes.body.code, 'INVALID_ACADEMIC_REFERENCE');

    // Cross-tenant Subject rejected
    const crossSubjRes = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectOtherTenant._id),
        questionType: 'true_false',
        questionText: 'Cross tenant subject reference.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(crossSubjRes.status, 400);

    // Branch-scoped session mismatch rejected
    const branchMismatchRes = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionNorth._id),
        questionType: 'true_false',
        questionText: 'Session belongs to North branch, question targets Main branch.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(branchMismatchRes.status, 400);

    // Archived branch rejected even for owner
    await Branch.updateOne({ _id: w.a3._id }, { $set: { status: 'archived', archivedAt: new Date() } }).byTenant(w.A._id);
    const archivedBranchRes = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a3._id),
        questionType: 'true_false',
        questionText: 'Archived branch should reject creation.',
        answerKey: { correctOptionIds: ['opt_true'] },
      },
    });
    assert.equal(archivedBranchRes.status, 403);
    assert.equal(archivedBranchRes.body.code, 'BRANCH_ARCHIVED');

    // Valid full academic mapping + chapter/topic/learningOutcome/tags normalization
    const validRes = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectLinked._id),
        chapterNumber: 4,
        chapterTitle: 'Chemical Bonding',
        topic: 'Hybridization',
        learningOutcome: 'Predict molecular geometry using VSEPR and sp hybridization.',
        questionType: 'single_choice',
        questionText: 'What is the hybridization of carbon in methane (CH4)?',
        options: [
          { optionId: 'a', text: 'sp' },
          { optionId: 'b', text: 'sp2' },
          { optionId: 'c', text: 'sp3' },
        ],
        answerKey: { correctOptionIds: ['c'] },
        difficulty: 'medium',
        marks: 4,
        negativeMarks: 1,
        tags: ['Organic', 'organic', 'Hybridization', 'NEET-2026'],
        status: 'published',
      },
    });
    assert.equal(validRes.status, 201, JSON.stringify(validRes.body));
    const q = validRes.body.data.question;
    assert.equal(q.chapterNumber, 4);
    assert.equal(q.chapterTitle, 'Chemical Bonding');
    assert.equal(q.learningOutcome, 'Predict molecular geometry using VSEPR and sp hybridization.');
    assert.deepEqual(q.tags, ['organic', 'hybridization', 'neet-2026']);

    // Updating courseId to courseB (where subjectLinked is NOT linked) must fail CourseSubject validation
    const moveCourseFail = await http.patch(`/api/questions/${q._id}`, {
      as: w.tutorA1,
      body: { courseId: String(courseB._id) },
    });
    assert.equal(moveCourseFail.status, 400);
    assert.equal(moveCourseFail.body.code, 'INVALID_ACADEMIC_REFERENCE');
  });

  it('computes tenant-isolated and role-scoped aggregated summary counts via GET /api/questions/summary', async () => {
    // Seed 4 questions in Institute A across ownerA (published + draft across a1/a2) and tutorA1 (published + archived)
    await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        courseId: String(courseA._id),
        subjectId: String(subjectLinked._id),
        questionType: 'single_choice',
        questionText: 'Summary Q1 published tutor Chemistry Easy',
        options: [{ text: 'A' }, { text: 'B' }],
        answerKey: { correctOptionIds: ['opt_1'] },
        difficulty: 'easy',
        marks: 4,
        tags: ['thermodynamics', 'neet'],
        status: 'published',
      },
    });

    const archQ = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectLinked._id),
        questionType: 'fill_blank',
        questionText: 'Summary Q2 archived tutor Chemistry',
        answerKey: { acceptedAnswers: ['enthalpy'] },
        difficulty: 'hard',
        marks: 2,
        tags: ['thermodynamics'],
        status: 'draft',
      },
    });
    await http.post(`/api/questions/${archQ.body.data.question._id}/archive`, { as: w.tutorA1, body: {} });

    // Owner creates 1 published in North branch a2 and 1 draft in a1 (neither visible as editable draft for tutorA1)
    await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a2._id),
        subjectId: String(subjectUnlinked._id),
        questionType: 'true_false',
        questionText: 'Summary Q3 published North History',
        answerKey: { correctOptionIds: ['opt_true'] },
        difficulty: 'medium',
        marks: 1,
        tags: ['modern-history'],
        status: 'published',
      },
    });

    await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectUnlinked._id),
        questionType: 'long_answer',
        questionText: 'Summary Q4 owner draft a1 History',
        answerKey: { rubric: 'Detailed essay' },
        difficulty: 'hard',
        marks: 10,
        status: 'draft',
      },
    });

    // Owner sees all 4 questions (3 active, 1 archived)
    const ownerSum = await http.get('/api/questions/summary', { as: w.ownerA });
    assert.equal(ownerSum.status, 200, JSON.stringify(ownerSum.body));
    assert.equal(ownerSum.body.data.total, 4);
    assert.equal(ownerSum.body.data.activeTotal, 3);
    assert.deepEqual(ownerSum.body.data.byStatus, { draft: 1, published: 2, archived: 1 });
    assert.equal(ownerSum.body.data.byType.single_choice, 1);
    assert.equal(ownerSum.body.data.byType.true_false, 1);
    assert.equal(ownerSum.body.data.byType.long_answer, 1);
    assert.equal(ownerSum.body.data.byType.fill_blank, 0); // excluded from active breakdowns when archived
    assert.equal(ownerSum.body.data.byDifficulty.easy, 1);
    assert.equal(ownerSum.body.data.byDifficulty.medium, 1);
    assert.equal(ownerSum.body.data.byDifficulty.hard, 1);

    // Filter summary by subjectLinked
    const chemSum = await http.get(`/api/questions/summary?subjectId=${subjectLinked._id}`, { as: w.ownerA });
    assert.equal(chemSum.status, 200);
    assert.equal(chemSum.body.data.total, 2);
    assert.equal(chemSum.body.data.activeTotal, 1);

    // Branch Admin A1 sees only branch a1 / createdBy items (excludes North Q3)
    const admin1Sum = await http.get('/api/questions/summary', { as: w.adminA1 });
    assert.equal(admin1Sum.status, 200);
    assert.equal(admin1Sum.body.data.total, 3);

    // Branch Admin A1 cannot query unassigned branch a2
    const admin1Unowned = await http.get(`/api/questions/summary?branchId=${w.a2._id}`, { as: w.adminA1 });
    assert.equal(admin1Unowned.status, 403);

    // Tutor A1 sees only own 2 questions (1 published, 1 archived)
    const tutorSum = await http.get('/api/questions/summary', { as: w.tutorA1 });
    assert.equal(tutorSum.status, 200);
    assert.equal(tutorSum.body.data.total, 2);

    // Cross-tenant isolation: Institute B sees zero questions
    const otherSum = await http.get('/api/questions/summary', { as: w.ownerB });
    assert.equal(otherSum.status, 200);
    assert.equal(otherSum.body.data.total, 0);
    assert.equal(otherSum.body.data.activeTotal, 0);

    // Non-staff forbidden
    const stuSum = await http.get('/api/questions/summary', { as: w.studentA1 });
    assert.equal(stuSum.status, 403);
  });
});
