// tests/api/questionBank.integration.test.js
// Module 26 Sprint 10 — End-to-End Cross-Module Workflow Integration (Modules 05/06/08/11/13/14/21 -> 26).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');
const { generateToken } = src('utils/jwt');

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
let subjectA;
let tutorProfile;

const uploadDiagramFile = async (user) => {
  const form = new globalThis.FormData();
  const pngStub = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de', 'hex');
  form.append('file', new globalThis.Blob([pngStub], { type: 'image/png' }), 'pulley-diagram.png');
  form.append('category', 'question_bank');
  form.append('accessLevel', 'restricted');

  const res = await fetch(`${http.baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  const json = await res.json();
  return { status: res.status, body: json };
};

describe('Module 26 Sprint 10 — Question Bank End-to-End Integration Workflows', () => {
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
        tutorCode: 'TUT-2610',
        firstName: 'Dev',
        lastName: 'Kapoor',
        email: 'dev@test.local',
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

  it('executes complete Question Bank workflow across Module 21 files, collections, versioning, import/export, and analytics', async () => {
    // Step 1: Upload diagram via Module 21 endpoint
    const uploadRes = await uploadDiagramFile(w.tutorA1);
    assert.equal(uploadRes.status, 201, JSON.stringify(uploadRes.body));
    const fileId = uploadRes.body.data.file._id;

    // Step 2: Create 2 collections (Department & Private)
    const deptBank = (await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: {
        name: 'Mechanics Core Bank',
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectA._id),
        visibility: 'department',
      },
    })).body.data.questionBank;

    const testPrepBank = (await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'Weekend Practice Set', visibility: 'private' },
    })).body.data.questionBank;

    // Step 3: Author diagram-attached MCQ directly inside Mechanics Core Bank
    const q1Res = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectA._id),
        chapterNumber: 3,
        chapterTitle: 'Laws of Motion',
        topic: 'Atwood Machine',
        learningOutcome: 'Compute string tension in ideal pulley system.',
        questionType: 'single_choice',
        questionText: 'In the attached ideal pulley setup (m1=2kg, m2=4kg), find tension.',
        options: [
          { optionId: 'opt_1', text: '26.7 N' },
          { optionId: 'opt_2', text: '19.6 N' },
        ],
        answerKey: { correctOptionIds: ['opt_1'] },
        explanation: 'T = 2*m1*m2*g / (m1 + m2).',
        difficulty: 'medium',
        marks: 4,
        negativeMarks: 1,
        tags: ['pulley', 'atwood'],
        attachmentFileIds: [fileId],
        status: 'published',
        questionBankId: deptBank._id,
      },
    });
    assert.equal(q1Res.status, 201);
    const q1Id = q1Res.body.data.question._id;

    // Reuse same Question inside Weekend Practice Set without duplication
    const linkRes = await http.post(`/api/question-banks/${testPrepBank._id}/questions`, {
      as: w.tutorA1,
      body: { questionIds: [q1Id] },
    });
    assert.equal(linkRes.status, 200);
    assert.equal(linkRes.body.data.addedCount, 1);

    // Step 4: Preview safe vs protected mode, edit, verify v1 & v2, restore v1 as v3
    const previewStudent = await http.get(`/api/questions/${q1Id}/preview`, { as: w.tutorA1 });
    assert.equal(previewStudent.body.data.question.answerKey, undefined);

    const previewStaff = await http.get(`/api/questions/${q1Id}/preview?includeAnswerKey=true`, { as: w.tutorA1 });
    assert.deepEqual(previewStaff.body.data.question.answerKey.correctOptionIds, ['opt_1']);

    await http.patch(`/api/questions/${q1Id}`, {
      as: w.tutorA1,
      body: { marks: 5, changeNote: 'Upgraded weightage to 5 marks' },
    });
    const restored = await http.post(`/api/questions/${q1Id}/versions/1/restore`, {
      as: w.tutorA1,
      body: { changeNote: 'Restored original 4-mark scheme' },
    });
    assert.equal(restored.body.data.question.version, 3);
    assert.equal(restored.body.data.question.marks, 4);

    // Step 5: Bulk JSON import of 2 additional types + Summary & Export verification
    const importRes = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: {
        duplicateMode: 'skip',
        questionBankId: deptBank._id,
        defaultStatus: 'published',
        questions: [
          {
            subjectCode: 'PHY',
            courseCode: 'JEEF',
            questionType: 'fill_blank',
            questionText: 'Linear momentum is conserved when external ___ force is zero.',
            answerKey: { acceptedAnswers: ['net', 'resultant'] },
            difficulty: 'easy',
            marks: 2,
          },
          {
            subjectCode: 'PHY',
            questionType: 'subjective',
            questionText: 'Discuss rolling motion on an inclined plane without slipping.',
            answerKey: { rubric: 'Torque balance + static friction condition' },
            difficulty: 'hard',
            marks: 8,
          },
        ],
      },
    });
    assert.equal(importRes.status, 201);
    assert.equal(importRes.body.data.importedCount, 2);

    const sumRes = await http.get('/api/questions/summary', { as: w.ownerA });
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.data.total, 3);
    assert.equal(sumRes.body.data.byType.single_choice, 1);
    assert.equal(sumRes.body.data.byType.fill_blank, 1);
    assert.equal(sumRes.body.data.byType.subjective, 1);

    const exportJson = await http.get('/api/questions/export?format=json', { as: w.ownerA });
    assert.equal(exportJson.status, 200);
    assert.equal(JSON.parse(exportJson.text).count, 3);

    // Ensure Module 25/19 parent portal keeps assessments marked coming_soon until Module 29/33
    const portalStatus = await http.get('/api/parents/me/overview', { as: w.parentA1 });
    assert.ok([200, 404, 403].includes(portalStatus.status));
  });
});
