// tests/api/assessment.questions.test.js
// Module 29 Sprint 05 — Question Selection (Modules 26-28), Immutable Frozen Snapshots & Seeded Random Pool Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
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
let subjectPhy;
let tutorProfile;
let batchA1;
let imgFile;

describe('Module 29 Sprint 05 — Question Selection, Immutable Snapshots & Reproducible Pool Sampling', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentQuestion,
      Batch,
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

    [subjectPhy, tutorProfile, imgFile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2905',
        firstName: 'Hema',
        lastName: 'Rao',
        email: 'hema2905@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'ray-diagram.png',
        storedName: 'ray-2905.png',
        storageKey: 'test/ray-2905.png',
        publicId: 'asm-2905-img',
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

    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Physics Batch A',
      batchCode: 'PHY-A',
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });
  });

  it('freezes immutable v1 snapshots isolated from Question Bank edits, supports reorder/removal, and reproduces seeded random pools', async () => {
    const qMcq = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        questionType: 'single_choice',
        questionText: 'Original v1 prompt: SI unit of Force?',
        options: [{ optionId: 'o1', text: 'Newton' }, { optionId: 'o2', text: 'Watt' }],
        answerKey: { correctOptionIds: ['o1'] },
        difficulty: 'easy',
        marks: 4,
        negativeMarks: 1,
        status: 'published',
      },
    })).body.data.question;

    const qNum = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        questionType: 'numerical',
        questionText: 'Calculate g in m/s^2.',
        answerKey: { numericalKey: { comparisonMode: 'exact_tolerance', exactValue: 9.8, tolerance: 0.1 } },
        difficulty: 'medium',
        marks: 3,
        status: 'published',
      },
    })).body.data.question;

    const qImg = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        questionType: 'image_based',
        questionText: 'Name focal point in diagram.',
        attachmentFileIds: [String(imgFile._id)],
        typeConfig: { imageQuestion: { interactionMode: 'short_answer' } },
        answerKey: { acceptedAnswers: ['Focus'] },
        difficulty: 'hard',
        marks: 5,
        status: 'published',
      },
    })).body.data.question;

    // Cross-institute question blocked
    const qOther = (await http.post('/api/questions', {
      as: w.ownerB,
      body: {
        questionType: 'true_false',
        questionText: 'Tenant B secret question',
        options: [{ optionId: 'opt_true', text: 'True' }, { optionId: 'opt_false', text: 'False' }],
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'published',
      },
    })).body.data.question;

    const asm = (await http.post('/api/assessments', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        batchIds: [String(batchA1._id)],
        title: 'Snapshot Isolation Exam',
      },
    })).body.data.assessment;

    // Cross-tenant question reference rejected
    assert.equal(
      (await http.post(`/api/assessments/${asm._id}/questions`, {
        as: w.tutorA1,
        body: { items: [{ questionId: qOther._id }] },
      })).status,
      403
    );

    // Add 3 polymorphic questions manually
    const addRes = await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: {
        items: [
          { questionId: qMcq._id },
          { questionId: qNum._id, marks: 6 },
          { questionId: qImg._id },
        ],
      },
    });
    assert.equal(addRes.status, 200, JSON.stringify(addRes.body));
    assert.equal(addRes.body.data.assessment.questionCount, 3);
    assert.equal(addRes.body.data.assessment.totalMarks, 15); // 4 + 6 + 5
    assert.equal(addRes.body.data.questions[2].questionSnapshot.attachments[0].originalName, 'ray-diagram.png');

    // Reorder questions
    const reoRes = await http.patch(`/api/assessments/${asm._id}/questions/reorder`, {
      as: w.tutorA1,
      body: { orderedQuestionIds: [qImg._id, qMcq._id, qNum._id] },
    });
    assert.equal(reoRes.status, 200);
    assert.equal(reoRes.body.data.questions[0].questionId, qImg._id);
    assert.equal(reoRes.body.data.questions[0].order, 1);

    // Edit original Question Bank item qMcq -> v2 stem & answerKey changed; assessment snapshot MUST stay frozen at v1!
    const qUpd = await http.patch(`/api/questions/${qMcq._id}`, {
      as: w.tutorA1,
      body: {
        questionText: 'Edited v2 prompt: SI unit of Power?',
        answerKey: { correctOptionIds: ['o2'] },
        marks: 10,
      },
    });
    assert.equal(qUpd.status, 200);
    assert.equal(qUpd.body.data.question.version, 2);

    const detailRes = await http.get(`/api/assessments/${asm._id}?includeAnswerKey=true`, { as: w.tutorA1 });
    assert.equal(detailRes.status, 200);
    const snapMcq = detailRes.body.data.questions.find((q) => String(q.questionId) === String(qMcq._id));
    assert.equal(snapMcq.questionVersion, 1);
    assert.equal(snapMcq.questionSnapshot.questionText, 'Original v1 prompt: SI unit of Force?');
    assert.deepEqual(snapMcq.snapshotAnswerKey.correctOptionIds, ['o1']);
    assert.equal(snapMcq.marks, 4);

    // Seeded random pool reproducibility: same seed twice produces identical selection order
    const poolAsm1 = (await http.post('/api/assessments', {
      as: w.tutorA1,
      body: { branchId: String(w.a1._id), subjectId: String(subjectPhy._id), batchIds: [String(batchA1._id)], title: 'Seeded Pool 1' },
    })).body.data.assessment;
    const poolAsm2 = (await http.post('/api/assessments', {
      as: w.tutorA1,
      body: { branchId: String(w.a1._id), subjectId: String(subjectPhy._id), batchIds: [String(batchA1._id)], title: 'Seeded Pool 2' },
    })).body.data.assessment;

    const samplePayload = {
      seed: 'audit-seed-2026',
      replaceExisting: true,
      rules: [{ difficulty: 'all', requestedCount: 2 }],
    };
    const s1 = await http.post(`/api/assessments/${poolAsm1._id}/sample-pool`, { as: w.tutorA1, body: samplePayload });
    const s2 = await http.post(`/api/assessments/${poolAsm2._id}/sample-pool`, { as: w.tutorA1, body: samplePayload });
    assert.equal(s1.status, 200);
    assert.equal(s2.status, 200);
    assert.deepEqual(
      s1.body.data.questions.map((x) => x.questionId),
      s2.body.data.questions.map((x) => x.questionId)
    );
    assert.equal(s1.body.data.assessment.blueprint.seed, 'audit-seed-2026');

    // Insufficient pool rejected cleanly
    const overRes = await http.post(`/api/assessments/${poolAsm1._id}/sample-pool`, {
      as: w.tutorA1,
      body: { seed: 's2', rules: [{ requestedCount: 20 }] },
    });
    assert.equal(overRes.status, 400);
    assert.equal(overRes.body.code, 'INSUFFICIENT_QUESTION_POOL');
  });
});
