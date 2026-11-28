// tests/api/question.importExport.test.js
// Module 26 Sprint 08 — Bulk JSON/CSV Import (1MB Payload Override, Dry-Run, Duplicate Handling) & Formula-Safe Export Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');
const { generateToken } = src('utils/jwt');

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
let courseA;
let subjectPhy;
let tutorProfile;

const uploadMultipartImport = async (user, filename, mimeType, contentStr, fields = {}) => {
  const form = new globalThis.FormData();
  form.append('file', new globalThis.Blob([contentStr], { type: mimeType }), filename);
  for (const [k, v] of Object.entries(fields)) {
    if (v !== undefined && v !== null) form.append(k, String(v));
  }
  const token = generateToken(String(user._id));
  const res = await fetch(`${http.baseUrl}/api/questions/import-file`, {
    method: 'POST',
    headers: { Cookie: `token=${token}` },
    body: form,
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

describe('Module 26 Sprint 08 — Bulk Question Import & Export APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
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

    [courseA, subjectPhy, tutorProfile] = await Promise.all([
      Course.create({ instituteId: w.A._id, name: 'JEE Main', courseCode: 'JEEM', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2608',
        firstName: 'Rohan',
        lastName: 'Kulkarni',
        email: 'rohan@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectPhy._id, order: 1, createdBy: w.ownerA._id });
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorProfile._id, branchId: w.a1._id, assignedBy: w.ownerA._id });
  });

  it('imports >10KB JSON batch using dedicated 1MB route limit, validates dry-run, resolves codes, and links collection', async () => {
    const bank = (await http.post('/api/question-banks', { as: w.ownerA, body: { name: 'Bulk Imported Bank' } })).body.data.questionBank;

    // Build 35 questions (> 12KB total JSON body, verifying /api/questions/import bypasses the global 10KB JSON cap)
    const batch = Array.from({ length: 35 }, (_, i) => ({
      subjectCode: 'PHY',
      courseCode: 'JEEM',
      questionType: 'single_choice',
      questionText: `Bulk Question ${i + 1}: Calculate net work done on a block moved ${i + 2} meters with steady constant force vector.`,
      options: [
        { optionId: 'opt_1', text: `${(i + 2) * 10} J` },
        { optionId: 'opt_2', text: `${(i + 2) * 20} J` },
      ],
      answerKey: { correctOptionIds: ['opt_1'] },
      explanation: `Force times displacement equals ${(i + 2) * 10} J for batch entry ${i + 1}.`,
      difficulty: i % 2 === 0 ? 'easy' : 'medium',
      marks: 4,
      negativeMarks: 1,
      tags: ['bulk', 'mechanics'],
    }));

    assert.ok(JSON.stringify({ questions: batch }).length > 10240, 'Payload must exceed 10KB to prove 1MB route limit');

    // Dry-run validates without writing
    const dryRes = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: { questions: batch, dryRun: true, questionBankId: bank._id },
    });
    assert.equal(dryRes.status, 200, JSON.stringify(dryRes.body));
    assert.equal(dryRes.body.data.dryRun, true);
    assert.equal(dryRes.body.data.validCount, 35);
    assert.equal(await Question.countDocuments({}).byTenant(w.A._id), 0);

    // Live import writes 35 questions + 35 versions + 35 QuestionBankItems
    const liveRes = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: { questions: batch, duplicateMode: 'skip', questionBankId: bank._id, defaultStatus: 'published' },
    });
    assert.equal(liveRes.status, 201, JSON.stringify(liveRes.body));
    assert.equal(liveRes.body.data.importedCount, 35);
    assert.equal(liveRes.body.data.skippedCount, 0);
    assert.equal(await Question.countDocuments({}).byTenant(w.A._id), 35);
    assert.equal(await QuestionVersion.countDocuments({}).byTenant(w.A._id), 35);
    assert.equal(await QuestionBankItem.countDocuments({ questionBankId: bank._id }).byTenant(w.A._id), 35);

    // Re-import first 2 items with duplicateMode=fail aborts 409, duplicateMode=skip skips cleanly
    const dupFail = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: { questions: batch.slice(0, 2), duplicateMode: 'fail' },
    });
    assert.equal(dupFail.status, 409);
    assert.equal(dupFail.body.code, 'DUPLICATE_QUESTION');

    const dupSkip = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: { questions: batch.slice(0, 2), duplicateMode: 'skip' },
    });
    assert.equal(dupSkip.status, 201);
    assert.equal(dupSkip.body.data.importedCount, 0);
    assert.equal(dupSkip.body.data.skippedCount, 2);

    // Reject >200 items
    const overLimit = Array.from({ length: 201 }, (_, i) => ({
      questionType: 'true_false',
      questionText: `Over limit item #${i + 1}`,
      answerKey: { correctOptionIds: ['opt_true'] },
    }));
    const overRes = await http.post('/api/questions/import', {
      as: w.ownerA,
      body: { questions: overLimit },
    });
    assert.equal(overRes.status, 400);
  });

  it('imports CSV/JSON multipart files, enforces file checks, and exports JSON & formula-safe CSV within RBAC/tenant boundaries', async () => {
    // Reject non-csv/json file extension
    const badExt = await uploadMultipartImport(w.ownerA, 'notes.txt', 'text/plain', 'questionText\nhello');
    assert.equal(badExt.status, 400);
    assert.equal(badExt.body.code, 'UNSUPPORTED_IMPORT_FORMAT');

    // Valid CSV including quoted commas, true_false, fill_blank, and formula-injection string to verify export neutralization!
    const csvContent = [
      'questionType,questionText,optionA,optionB,optionC,optionD,correctOptions,explanation,difficulty,marks,negativeMarks,subjectCode,tags,status',
      'single_choice,"Determine pressure, force over area, in SI units",Newton,Pascal,Joule,Watt,B,"Pascal = N/m^2",easy,4,1,PHY,"physics;pressure",published',
      'fill_blank,"=SUM(1,2) formula test blank ___",,,, ,three,"Formula string neutralized on export",medium,2,0,PHY,"security",published',
    ].join('\n');

    const csvImport = await uploadMultipartImport(w.ownerA, 'physics.csv', 'text/csv', csvContent, {
      duplicateMode: 'skip',
      defaultStatus: 'published',
    });
    assert.equal(csvImport.status, 201, JSON.stringify(csvImport.body));
    assert.equal(csvImport.body.data.importedCount, 2);

    // Owner creates 1 draft that tutorA1 cannot export
    await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'true_false',
        questionText: 'Owner private draft excluded from tutor export.',
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'draft',
      },
    });

    // Export CSV as tutorA1 -> contains 2 published questions, neutralizes leading `=SUM(1,2)` with `'=SUM(1,2)`!
    const csvExp = await http.get('/api/questions/export?format=csv', { as: w.tutorA1 });
    assert.equal(csvExp.status, 200);
    assert.match(csvExp.headers.get('content-type') || '', /text\/csv/i);
    assert.match(csvExp.text, /Pascal = N\/m\^2/);
    assert.match(csvExp.text, /"'=SUM\(1,2\) formula test blank ___"/);
    assert.ok(!csvExp.text.includes('Owner private draft excluded from tutor export'));

    // Export JSON without answer keys (`includeAnswerKey=false`)
    const jsonExpSafe = await http.get('/api/questions/export?format=json&includeAnswerKey=false', { as: w.tutorA1 });
    assert.equal(jsonExpSafe.status, 200);
    const parsedJson = JSON.parse(jsonExpSafe.text);
    assert.equal(parsedJson.count, 2);
    assert.equal(parsedJson.questions[0].answerKey, undefined);
    assert.equal(parsedJson.questions[0].explanation, undefined);

    // Tenant isolation & RBAC gates on import/export
    const otherExport = await http.get('/api/questions/export?format=json', { as: w.ownerB });
    assert.equal(otherExport.status, 200);
    assert.equal(JSON.parse(otherExport.text).count, 0);

    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/questions/export?format=json', { as: actor })).status, 403);
      assert.equal(
        (await http.post('/api/questions/import', {
          as: actor,
          body: { questions: [{ questionType: 'true_false', questionText: 'No access', answerKey: { correctOptionIds: ['opt_true'] } }] },
        })).status,
        403
      );
    }
  });
});
