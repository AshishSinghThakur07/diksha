// tests/api/questionBank.collections.test.js
// Module 26 Sprint 05 — Question Bank Collections CRUD, Reusable M:N Items, Visibility, Reorder & Tenant Isolation Tests.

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

describe('Module 26 Sprint 05 — Question Bank Collections & M:N Item Associations', () => {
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
      Course.create({ instituteId: w.A._id, name: 'JEE Advanced', courseCode: 'JEEA', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MATH', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2605',
        firstName: 'Meera',
        lastName: 'Nair',
        email: 'meera@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await CourseSubject.create({ instituteId: w.A._id, courseId: courseA._id, subjectId: subjectA._id, order: 1, createdBy: w.ownerA._id });
    await TutorBranchAssignment.create({ instituteId: w.A._id, tutorId: tutorProfile._id, branchId: w.a1._id, assignedBy: w.ownerA._id });
  });

  it('creates, deduplicates, updates with concurrency check, filters by visibility, and isolates tenants', async () => {
    // Idempotent bank creation by tutor
    const createRes = await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: {
        name: 'Calculus Practice Vault',
        description: 'Limits, continuity and derivatives.',
        branchId: String(w.a1._id),
        academicSessionId: String(sessionA._id),
        courseId: String(courseA._id),
        subjectId: String(subjectA._id),
        visibility: 'private',
        clientRequestId: 'qb-req-1',
      },
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const tutorBank = createRes.body.data.questionBank;
    assert.equal(tutorBank.visibility, 'private');
    assert.equal(tutorBank.questionCount, 0);

    const idemRes = await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'Calculus Practice Vault', clientRequestId: 'qb-req-1' },
    });
    assert.equal(idemRes.status, 200);
    assert.equal(idemRes.body.data.deduplicated, true);

    // Same owner cannot create duplicate active bank name
    const dupName = await http.post('/api/question-banks', {
      as: w.tutorA1,
      body: { name: 'Calculus Practice Vault', visibility: 'institute' },
    });
    assert.equal(dupName.status, 409);
    assert.equal(dupName.body.code, 'DUPLICATE_QUESTION_BANK');

    // Owner creates 3 banks: private, department (a1), department (a2), and institute-wide
    const ownerPriv = await http.post('/api/question-banks', {
      as: w.ownerA,
      body: { name: 'Owner Secret Exam Set', visibility: 'private' },
    });
    const deptA1 = await http.post('/api/question-banks', {
      as: w.ownerA,
      body: { name: 'Main Branch Dept Bank', branchId: String(w.a1._id), visibility: 'department' },
    });
    const deptA2 = await http.post('/api/question-banks', {
      as: w.ownerA,
      body: { name: 'North Branch Dept Bank', branchId: String(w.a2._id), visibility: 'department' },
    });
    assert.equal(ownerPriv.status, 201);
    assert.equal(deptA1.status, 201);
    assert.equal(deptA2.status, 201);

    // Visibility matrix checks:
    // Tutor A1 sees: tutorBank (own private) + deptA1 (department on assigned a1) = 2
    const tutorList = await http.get('/api/question-banks', { as: w.tutorA1 });
    assert.equal(tutorList.status, 200);
    assert.deepEqual(
      tutorList.body.data.questionBanks.map((b) => b.name).sort(),
      ['Calculus Practice Vault', 'Main Branch Dept Bank']
    );

    // Branch Admin A1 sees: deptA1 (department on a1) only (private banks of others hidden, deptA2 hidden)
    const admin1List = await http.get('/api/question-banks', { as: w.adminA1 });
    assert.equal(admin1List.status, 200);
    assert.deepEqual(admin1List.body.data.questionBanks.map((b) => b.name), ['Main Branch Dept Bank']);

    // Tutor cannot read ownerPriv or deptA2
    assert.equal((await http.get(`/api/question-banks/${ownerPriv.body.data.questionBank._id}`, { as: w.tutorA1 })).status, 404);
    assert.equal((await http.get(`/api/question-banks/${deptA2.body.data.questionBank._id}`, { as: w.tutorA1 })).status, 404);

    // Tutor cannot mutate deptA1 even though tutor can read it
    const tutorMutateDept = await http.patch(`/api/question-banks/${deptA1.body.data.questionBank._id}`, {
      as: w.tutorA1,
      body: { name: 'Hijacked Dept Bank' },
    });
    assert.equal(tutorMutateDept.status, 403);

    // Optimistic concurrency update on tutorBank
    const updOk = await http.patch(`/api/question-banks/${tutorBank._id}`, {
      as: w.tutorA1,
      body: {
        visibility: 'institute',
        expectedUpdatedAt: tutorBank.updatedAt,
      },
    });
    assert.equal(updOk.status, 200);
    assert.equal(updOk.body.data.questionBank.visibility, 'institute');

    const staleUpd = await http.patch(`/api/question-banks/${tutorBank._id}`, {
      as: w.tutorA1,
      body: { name: 'Stale', expectedUpdatedAt: tutorBank.updatedAt },
    });
    assert.equal(staleUpd.status, 409);

    // Now tutorBank is institute-wide so adminA1 & ownerB isolation check
    assert.equal((await http.get(`/api/question-banks/${tutorBank._id}`, { as: w.adminA1 })).status, 200);
    assert.equal((await http.get(`/api/question-banks/${tutorBank._id}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get('/api/question-banks', { as: w.ownerB })).body.data.questionBanks.length, 0);

    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/question-banks', { as: actor })).status, 403);
      assert.equal((await http.post('/api/question-banks', { as: actor, body: { name: 'Nope' } })).status, 403);
    }
  });

  it('links reusable questions across multiple collections without duplication, reorders, removes cleanly, and archives/restores', async () => {
    const bank1 = (await http.post('/api/question-banks', { as: w.tutorA1, body: { name: 'Bank Alpha', visibility: 'institute' } })).body.data.questionBank;
    const bank2 = (await http.post('/api/question-banks', { as: w.tutorA1, body: { name: 'Bank Beta', visibility: 'private' } })).body.data.questionBank;

    // Create Q1 directly inside Bank Alpha + standalone Q2
    const q1Res = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'Derivative of sin(x) is?',
        options: [{ optionId: 'a', text: 'cos(x)' }, { optionId: 'b', text: '-cos(x)' }],
        answerKey: { correctOptionIds: ['a'] },
        status: 'published',
        questionBankId: bank1._id,
      },
    });
    assert.equal(q1Res.status, 201);
    const q1Id = q1Res.body.data.question._id;

    const q2Res = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'true_false',
        questionText: 'Integral of 1/x for x>0 is ln(x) + C.',
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'published',
      },
    });
    assert.equal(q2Res.status, 201);
    const q2Id = q2Res.body.data.question._id;

    // Add both Q1 and Q2 to Bank Beta (Q1 is shared across both banks without duplicating Question!)
    const addBeta = await http.post(`/api/question-banks/${bank2._id}/questions`, {
      as: w.tutorA1,
      body: { questionIds: [q1Id, q2Id] },
    });
    assert.equal(addBeta.status, 200, JSON.stringify(addBeta.body));
    assert.equal(addBeta.body.data.addedCount, 2);
    assert.equal(addBeta.body.data.skippedCount, 0);
    assert.equal(addBeta.body.data.questionBank.questionCount, 2);

    // Re-adding skips duplicates cleanly
    const reAddBeta = await http.post(`/api/question-banks/${bank2._id}/questions`, {
      as: w.tutorA1,
      body: { questionIds: [q1Id] },
    });
    assert.equal(reAddBeta.status, 200);
    assert.equal(reAddBeta.body.data.addedCount, 0);
    assert.equal(reAddBeta.body.data.skippedCount, 1);

    // Still only 2 Question docs in DB
    assert.equal(await Question.countDocuments({}).byTenant(w.A._id), 2);
    assert.equal(await QuestionBankItem.countDocuments({}).byTenant(w.A._id), 3);

    // Reorder Bank Beta items -> [q2Id, q1Id]
    const reorderRes = await http.patch(`/api/question-banks/${bank2._id}/questions/reorder`, {
      as: w.tutorA1,
      body: { orderedQuestionIds: [q2Id, q1Id] },
    });
    assert.equal(reorderRes.status, 200);
    assert.deepEqual(
      reorderRes.body.data.items.map((item) => String(item._id)),
      [q2Id, q1Id]
    );

    // Get bank with answer key protection check (default hidden, explicit true returns key)
    const bankDefault = await http.get(`/api/question-banks/${bank2._id}`, { as: w.tutorA1 });
    assert.equal(bankDefault.status, 200);
    assert.equal(bankDefault.body.data.items[0].answerKey, undefined);

    const bankWithKeys = await http.get(`/api/question-banks/${bank2._id}?includeAnswerKey=true`, { as: w.tutorA1 });
    assert.equal(bankWithKeys.status, 200);
    assert.deepEqual(bankWithKeys.body.data.items[0].answerKey.correctOptionIds, ['opt_true']);

    // Remove Q1 from Bank Beta -> Q1 remains in Bank Alpha and in Question collection
    const rmRes = await http.delete(`/api/question-banks/${bank2._id}/questions/${q1Id}`, { as: w.tutorA1 });
    assert.equal(rmRes.status, 200);
    assert.equal(rmRes.body.data.questionBank.questionCount, 1);
    assert.equal(await Question.countDocuments({}).byTenant(w.A._id), 2);
    const bankAlphaCheck = await http.get(`/api/question-banks/${bank1._id}`, { as: w.tutorA1 });
    assert.equal(bankAlphaCheck.body.data.items.length, 1);

    // Archive bank blocks adding items until restored
    const archBank = await http.post(`/api/question-banks/${bank2._id}/archive`, { as: w.tutorA1, body: {} });
    assert.equal(archBank.status, 200);
    assert.equal(archBank.body.data.questionBank.status, 'archived');

    const addWhileArchived = await http.post(`/api/question-banks/${bank2._id}/questions`, {
      as: w.tutorA1,
      body: { questionIds: [q1Id] },
    });
    assert.equal(addWhileArchived.status, 400);
    assert.equal(addWhileArchived.body.code, 'QUESTION_BANK_ARCHIVED');

    const restoreBank = await http.post(`/api/question-banks/${bank2._id}/restore`, { as: w.tutorA1, body: {} });
    assert.equal(restoreBank.status, 200);
    assert.equal(restoreBank.body.data.questionBank.status, 'active');

    // Archived question cannot be added to active bank
    await http.post(`/api/questions/${q1Id}/archive`, { as: w.tutorA1, body: {} });
    const addArchQ = await http.post(`/api/question-banks/${bank2._id}/questions`, {
      as: w.tutorA1,
      body: { questionIds: [q1Id] },
    });
    assert.equal(addArchQ.status, 400);
    assert.equal(addArchQ.body.code, 'QUESTION_ARCHIVED');
  });
});
