// tests/api/question.versions-preview.test.js
// Module 26 Sprint 07 — Question Preview (Answer-Key Guarded), Immutable Version History & Forward Restore Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Course = src('models/Course');
const Question = src('models/Question');
const QuestionVersion = src('models/QuestionVersion');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');

let http;
let w;
let subjectA;
let tutorProfile;

describe('Module 26 Sprint 07 — Question Preview & Immutable Version History APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Course, Question, QuestionVersion, Subject, Tutor, TutorBranchAssignment);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectA, tutorProfile] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2607',
        firstName: 'Ananya',
        lastName: 'Sen',
        email: 'ananya@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
    ]);

    await TutorBranchAssignment.create({
      instituteId: w.A._id,
      tutorId: tutorProfile._id,
      branchId: w.a1._id,
      assignedBy: w.ownerA._id,
    });
  });

  it('previews questions with explicit answer-key toggling and preserves historical snapshots across edits and restores', async () => {
    // v1 creation
    const createRes = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        chapterNumber: 1,
        chapterTitle: 'Cell Biology',
        topic: 'Mitochondria',
        questionType: 'single_choice',
        questionText: 'Which organelle is known as the powerhouse of the cell?',
        options: [
          { optionId: 'a', text: 'Ribosome' },
          { optionId: 'b', text: 'Mitochondrion' },
          { optionId: 'c', text: 'Golgi apparatus' },
        ],
        answerKey: { correctOptionIds: ['b'] },
        explanation: 'Mitochondria synthesize ATP through oxidative phosphorylation.',
        marks: 4,
        negativeMarks: 1,
        status: 'published',
        changeNote: 'v1 initial question',
      },
    });
    assert.equal(createRes.status, 201);
    const qId = createRes.body.data.question._id;

    // Preview defaults to hiding answerKey & explanation even for author
    const previewSafe = await http.get(`/api/questions/${qId}/preview`, { as: w.tutorA1 });
    assert.equal(previewSafe.status, 200);
    assert.equal(previewSafe.body.data.previewMode, true);
    assert.equal(previewSafe.body.data.includeAnswerKey, false);
    assert.equal(previewSafe.body.data.question.answerKey, undefined);
    assert.equal(previewSafe.body.data.question.explanation, undefined);

    // Preview with ?includeAnswerKey=true returns answerKey for authorized staff
    const previewKey = await http.get(`/api/questions/${qId}/preview?includeAnswerKey=true`, { as: w.tutorA1 });
    assert.equal(previewKey.status, 200);
    assert.equal(previewKey.body.data.includeAnswerKey, true);
    assert.deepEqual(previewKey.body.data.question.answerKey.correctOptionIds, ['b']);
    assert.match(previewKey.body.data.question.explanation, /ATP/);

    // Student & other tenant cannot preview
    assert.equal((await http.get(`/api/questions/${qId}/preview?includeAnswerKey=true`, { as: w.studentA1 })).status, 403);
    assert.equal((await http.get(`/api/questions/${qId}/preview`, { as: w.ownerB })).status, 404);

    // Simulate question already referenced in an assessment (usageCount > 0), then edit twice (v2, v3)
    await Question.updateOne({ _id: qId }, { $set: { usageCount: 2 } }).byTenant(w.A._id);

    const v2Res = await http.patch(`/api/questions/${qId}`, {
      as: w.tutorA1,
      body: {
        questionText: 'Which eukaryotic organelle produces most of the cell ATP?',
        marks: 5,
        negativeMarks: 1,
        changeNote: 'Refined stem phrasing and marks to 5',
      },
    });
    assert.equal(v2Res.status, 200);
    assert.equal(v2Res.body.data.question.version, 2);

    const v3Res = await http.patch(`/api/questions/${qId}`, {
      as: w.tutorA1,
      body: {
        difficulty: 'hard',
        explanation: 'Cristae foldings increase surface area for ATP synthase.',
        changeNote: 'Updated difficulty and explanation',
      },
    });
    assert.equal(v3Res.status, 200);
    assert.equal(v3Res.body.data.question.version, 3);

    // List version timeline (newest first, strips secrets from summary)
    const verListRes = await http.get(`/api/questions/${qId}/versions`, { as: w.tutorA1 });
    assert.equal(verListRes.status, 200);
    assert.equal(verListRes.body.data.currentVersion, 3);
    assert.equal(verListRes.body.data.usageCount, 2);
    assert.deepEqual(
      verListRes.body.data.versions.map((v) => v.version),
      [3, 2, 1]
    );
    assert.equal(verListRes.body.data.versions[0].summary.answerKey, undefined);

    // Inspect v1 immutable snapshot directly
    const v1SnapRes = await http.get(`/api/questions/${qId}/versions/1`, { as: w.tutorA1 });
    assert.equal(v1SnapRes.status, 200);
    assert.equal(v1SnapRes.body.data.versionRecord.snapshot.questionText, 'Which organelle is known as the powerhouse of the cell?');
    assert.equal(v1SnapRes.body.data.versionRecord.snapshot.marks, 4);
    assert.deepEqual(v1SnapRes.body.data.versionRecord.snapshot.answerKey.correctOptionIds, ['b']);

    // Inspect v1 without answer key
    const v1NoKey = await http.get(`/api/questions/${qId}/versions/1?includeAnswerKey=false`, { as: w.tutorA1 });
    assert.equal(v1NoKey.body.data.versionRecord.snapshot.answerKey, undefined);

    // Unauthorized tutor (ownerA edits or another tutor) check: non-owner tutor cannot restore owner question
    const ownerQ = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        questionType: 'true_false',
        questionText: 'Owner question for restore permission check.',
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'published',
      },
    })).body.data.question;
    assert.equal(
      (await http.post(`/api/questions/${ownerQ._id}/versions/1/restore`, { as: w.tutorA1, body: {} })).status,
      403
    );

    // Restore v1 onto live question -> creates forward v4 while leaving v1, v2, v3 completely intact!
    const restoreRes = await http.post(`/api/questions/${qId}/versions/1/restore`, {
      as: w.tutorA1,
      body: { changeNote: 'Reverted to classic NCERT v1 wording' },
    });
    assert.equal(restoreRes.status, 200, JSON.stringify(restoreRes.body));
    const restoredQ = restoreRes.body.data.question;
    assert.equal(restoredQ.version, 4);
    assert.equal(restoredQ.questionText, 'Which organelle is known as the powerhouse of the cell?');
    assert.equal(restoredQ.marks, 4);

    // Verify all 4 historical versions preserved untouched
    const finalTimeline = await http.get(`/api/questions/${qId}/versions`, { as: w.ownerA });
    assert.deepEqual(
      finalTimeline.body.data.versions.map((v) => `${v.version}:${v.changeType}`),
      ['4:restored', '3:updated', '2:updated', '1:created']
    );

    // Confirm v3 snapshot still holds v3 text (nothing overwritten)
    const v3StillIntact = await http.get(`/api/questions/${qId}/versions/3`, { as: w.ownerA });
    assert.equal(v3StillIntact.body.data.versionRecord.snapshot.questionText, 'Which eukaryotic organelle produces most of the cell ATP?');
    assert.equal(v3StillIntact.body.data.versionRecord.snapshot.marks, 5);

    // Missing version returns 404
    const missingVer = await http.get(`/api/questions/${qId}/versions/99`, { as: w.tutorA1 });
    assert.equal(missingVer.status, 404);
  });
});
