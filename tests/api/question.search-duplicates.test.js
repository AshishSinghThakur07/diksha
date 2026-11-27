// tests/api/question.search-duplicates.test.js
// Module 26 Sprint 06 — Search, Multi-Facet Filtering, Pagination, Sorting, Attachments Filter & Duplicate Detection APIs.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const File = src('models/File');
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
let subjectPhysics;
let subjectMath;
let tutorProfile;
let fileQ;

describe('Module 26 Sprint 06 — Search, Filters, Pagination & Duplicate Detection APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AcademicSession,
      Course,
      CourseSubject,
      File,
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

    [sessionA, courseA, subjectPhysics, subjectMath, tutorProfile, fileQ] = await Promise.all([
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
      Course.create({ instituteId: w.A._id, name: 'Engineering Prep', courseCode: 'ENGG', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MATH', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2606',
        firstName: 'Siddharth',
        lastName: 'Das',
        email: 'sid@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'circuit-diagram.png',
        storedName: 'circuit-diagram-stored.png',
        storageKey: 'test/circuit-diagram.png',
        publicId: 'test-qb-circuit-diagram-1',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 2048,
        category: 'question_bank',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectPhysics._id, order: 1, createdBy: w.ownerA._id });
    await CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectMath._id, order: 2, createdBy: w.ownerA._id });
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorProfile._id, branchId: w.a1._id, assignedBy: w.ownerA._id });
  });

  it('filters across subject, chapter, topic, tags, creator, attachments, collection inclusion/exclusion, pagination & sorting', async () => {
    const bank = (await http.post('/api/question-banks', { as: w.tutorA1, body: { name: 'Physics Vault', visibility: 'institute' } })).body.data.questionBank;

    const q1 = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectPhysics._id),
        chapterNumber: 5,
        chapterTitle: 'Current Electricity',
        topic: 'Kirchhoff Laws',
        learningOutcome: 'Apply loop rule to multi-branch circuits',
        questionType: 'single_choice',
        questionText: 'Determine equivalent resistance across Wheatstone bridge diagram.',
        options: [{ optionId: 'a', text: '10 Ohm' }, { optionId: 'b', text: '20 Ohm' }],
        answerKey: { correctOptionIds: ['a'] },
        difficulty: 'hard',
        marks: 8,
        tags: ['circuits', 'bridge', 'diagrams'],
        attachmentFileIds: [String(fileQ._id)],
        status: 'published',
        questionBankId: bank._id,
      },
    })).body.data.question;

    const q2 = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectMath._id),
        chapterNumber: 1,
        chapterTitle: 'Matrices',
        topic: 'Determinants',
        learningOutcome: 'Evaluate 3x3 determinant properties',
        questionType: 'fill_blank',
        questionText: 'The determinant of an identity matrix is ___.',
        answerKey: { acceptedAnswers: ['1'] },
        difficulty: 'easy',
        marks: 2,
        tags: ['linear-algebra', 'matrices'],
        status: 'published',
      },
    })).body.data.question;

    const q3 = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectMath._id),
        chapterNumber: 2,
        chapterTitle: 'Integrals',
        topic: 'Definite Integrals',
        questionType: 'short_answer',
        questionText: 'Evaluate definite integral of sin(x) from 0 to pi.',
        answerKey: { acceptedAnswers: ['2'] },
        difficulty: 'medium',
        marks: 4,
        tags: ['calculus', 'definite'],
        status: 'draft',
      },
    })).body.data.question;

    // Multi-token search across stem + tags + learningOutcome
    const searchLoop = await http.get('/api/questions?search=circuits+loop+bridge', { as: w.tutorA1 });
    assert.equal(searchLoop.status, 200);
    assert.equal(searchLoop.body.data.questions.length, 1);
    assert.equal(searchLoop.body.data.questions[0]._id, q1._id);

    // Filter by hasAttachments
    const withAtt = await http.get('/api/questions?hasAttachments=true', { as: w.ownerA });
    assert.equal(withAtt.body.data.questions.length, 1);
    assert.equal(withAtt.body.data.questions[0]._id, q1._id);

    const noAtt = await http.get('/api/questions?hasAttachments=false', { as: w.ownerA });
    assert.equal(noAtt.body.data.questions.length, 2);

    // Filter by questionBankId and excludeBankId
    const inBank = await http.get(`/api/questions?questionBankId=${bank._id}`, { as: w.ownerA });
    assert.deepEqual(inBank.body.data.questions.map((x) => x._id), [q1._id]);

    const notInBank = await http.get(`/api/questions?excludeBankId=${bank._id}`, { as: w.ownerA });
    assert.equal(notInBank.body.data.questions.length, 2);
    assert.ok(!notInBank.body.data.questions.some((x) => x._id === q1._id));

    // Filter by tags, chapterNumber, difficulty, creator, status
    const tagMatch = await http.get('/api/questions?tags=linear-algebra,nonexistent', { as: w.ownerA });
    assert.deepEqual(tagMatch.body.data.questions.map((x) => x._id), [q2._id]);

    const ownerDraftOnly = await http.get(`/api/questions?createdBy=${w.ownerA._id}&status=draft`, { as: w.ownerA });
    assert.deepEqual(ownerDraftOnly.body.data.questions.map((x) => x._id), [q3._id]);

    // Sorting by marks & pagination (page 1 & page 2 with limit=2)
    const p1 = await http.get('/api/questions?sortBy=marks&sortOrder=asc&page=1&limit=2', { as: w.ownerA });
    assert.equal(p1.status, 200);
    assert.equal(p1.body.data.pagination.total, 3);
    assert.equal(p1.body.data.pagination.pages, 2);
    assert.deepEqual(p1.body.data.questions.map((x) => x.marks), [2, 4]);

    const p2 = await http.get('/api/questions?sortBy=marks&sortOrder=asc&page=2&limit=2', { as: w.ownerA });
    assert.deepEqual(p2.body.data.questions.map((x) => x.marks), [8]);
  });

  it('detects normalized duplicates via POST /api/questions/check-duplicate while excluding self and respecting visibility/tenants', async () => {
    const qPub = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhysics._id),
        questionType: 'single_choice',
        questionText: 'What is Ohm’s Law formula?',
        options: [{ optionId: 'a', text: 'V = IR' }, { optionId: 'b', text: 'P = VI' }],
        answerKey: { correctOptionIds: ['a'] },
        status: 'published',
      },
    })).body.data.question;

    // Owner creates an unpublished draft duplicate under Institute A (tutorA1 should NOT see draft questionText)
    const ownerDraftDup = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectMath._id),
        questionType: 'true_false',
        questionText: 'Every square matrix has an inverse.',
        answerKey: { correctOptionIds: ['opt_false'] },
        status: 'draft',
      },
    })).body.data.question;

    // Duplicate detected regardless of option order / whitespace / case
    const dupRes = await http.post('/api/questions/check-duplicate', {
      as: w.ownerA,
      body: {
        subjectId: String(subjectPhysics._id),
        questionType: 'single_choice',
        questionText: '  what is ohm’s law   formula? ',
        options: [{ text: 'p = vi' }, { text: 'v = ir' }],
      },
    });
    assert.equal(dupRes.status, 200, JSON.stringify(dupRes.body));
    assert.equal(dupRes.body.data.hasDuplicate, true);
    assert.equal(dupRes.body.data.matches[0]._id, qPub._id);
    assert.equal(dupRes.body.data.matches[0].readable, true);

    // excludeQuestionId ignores self during edit mode
    const selfRes = await http.post('/api/questions/check-duplicate', {
      as: w.tutorA1,
      body: {
        subjectId: String(subjectPhysics._id),
        questionType: 'single_choice',
        questionText: 'What is Ohm’s Law formula?',
        options: [{ text: 'V = IR' }, { text: 'P = VI' }],
        excludeQuestionId: qPub._id,
      },
    });
    assert.equal(selfRes.status, 200);
    assert.equal(selfRes.body.data.hasDuplicate, false);

    // Tutor checking duplicate against ownerA's unpublished draft gets hasDuplicate:true WITHOUT leaking draft prompt text
    const redactionCheck = await http.post('/api/questions/check-duplicate', {
      as: w.tutorA1,
      body: {
        subjectId: String(subjectMath._id),
        questionType: 'true_false',
        questionText: 'every square matrix has an inverse.',
      },
    });
    assert.equal(redactionCheck.status, 200);
    assert.equal(redactionCheck.body.data.hasDuplicate, true);
    assert.equal(redactionCheck.body.data.matches[0]._id, ownerDraftDup._id);
    assert.equal(redactionCheck.body.data.matches[0].readable, false);
    assert.equal(redactionCheck.body.data.matches[0].questionText, null);

    // Cross-tenant isolation: Institute B sees zero duplicates
    const crossDup = await http.post('/api/questions/check-duplicate', {
      as: w.ownerB,
      body: {
        subjectId: String(subjectPhysics._id),
        questionType: 'single_choice',
        questionText: 'What is Ohm’s Law formula?',
        options: [{ text: 'V = IR' }, { text: 'P = VI' }],
      },
    });
    assert.equal(crossDup.status, 200);
    assert.equal(crossDup.body.data.hasDuplicate, false);
  });
});
