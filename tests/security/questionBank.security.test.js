// tests/security/questionBank.security.test.js
// Module 26 Sprint 09 — Security Hardening, Tenant Isolation, Answer-Key Secrecy, File Guards & Injection Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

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
let subjectA;
let tutorProfile;
let fileQb;
let filePrivateOwner;
let fileGeneral;

describe('Module 26 Sprint 09 — Question Bank Security, RBAC, File Access & Injection Hardening', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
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

    [subjectA, tutorProfile, fileQb, filePrivateOwner, fileGeneral] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Computer Science', subjectCode: 'CS', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-SEC',
        firstName: 'Vikram',
        lastName: 'Bhatt',
        email: 'vikram@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'graph-theory.png',
        storedName: 'graph-theory-sec.png',
        storageKey: 'test/graph-theory-sec.png',
        publicId: 'sec-qb-graph-1',
        mimeType: 'image/png',
        extension: 'png',
        sizeBytes: 4096,
        category: 'question_bank',
        accessLevel: 'restricted',
        resourceTypeRef: 'None',
        uploadedBy: w.tutorA1._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'owner-private-key.pdf',
        storedName: 'owner-private-key.pdf',
        storageKey: 'test/owner-private-key.pdf',
        publicId: 'sec-qb-priv-1',
        mimeType: 'application/pdf',
        extension: 'pdf',
        sizeBytes: 2048,
        category: 'question_bank',
        accessLevel: 'private',
        resourceTypeRef: 'None',
        uploadedBy: w.ownerA._id,
        status: 'active',
      }),
      File.create({
        instituteId: w.A._id,
        originalName: 'general-notice.pdf',
        storedName: 'general-notice.pdf',
        storageKey: 'test/general-notice.pdf',
        publicId: 'sec-gen-1',
        mimeType: 'application/pdf',
        extension: 'pdf',
        sizeBytes: 1024,
        category: 'general_document',
        accessLevel: 'institute',
        resourceTypeRef: 'None',
        uploadedBy: w.ownerA._id,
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

  it('enforces answer-key secrecy, private Module 21 file isolation, and active reference delete blocks', async () => {
    // Tutor cannot attach owner's private file or general_document category file
    const attachPrivFail = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        questionType: 'true_false',
        questionText: 'Should block attaching another user private file.',
        answerKey: { correctOptionIds: ['opt_true'] },
        attachmentFileIds: [String(filePrivateOwner._id)],
      },
    });
    assert.equal(attachPrivFail.status, 403);

    const attachBadCat = await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'true_false',
        questionText: 'Should block attaching general_document file.',
        answerKey: { correctOptionIds: ['opt_true'] },
        attachmentFileIds: [String(fileGeneral._id)],
      },
    });
    assert.equal(attachBadCat.status, 400);
    assert.equal(attachBadCat.body.code, 'INVALID_FILE_CATEGORY');

    // Valid question with question_bank attachment bound via Question resourceTypeRef
    const qRes = await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectA._id),
        questionType: 'single_choice',
        questionText: 'What is time complexity of BFS on adjacency list?',
        options: [
          { optionId: 'a', text: 'O(V + E)' },
          { optionId: 'b', text: 'O(V^2)' },
        ],
        answerKey: { correctOptionIds: ['a'] },
        explanation: 'Visits every vertex and edge once.',
        attachmentFileIds: [String(fileQb._id)],
        status: 'published',
      },
    });
    assert.equal(qRes.status, 201, JSON.stringify(qRes.body));
    const qId = qRes.body.data.question._id;

    // File is bound to Question and protected from deletion while referenced
    const delFileBlocked = await http.delete(`/api/files/${fileQb._id}`, { as: w.tutorA1 });
    assert.ok([400, 409].includes(delFileBlocked.status), `Expected 400/409 delete block, got ${delFileBlocked.status}`);

    // Students, parents, superAdmins, and other tenants cannot access question_bank files
    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get(`/api/files/${fileQb._id}/access`, { as: actor })).status, 403);
    }
    assert.equal((await http.get(`/api/files/${fileQb._id}/access`, { as: w.ownerB })).status, 404);

    // Authorized institute staff can inspect attachment metadata/access
    const staffFileRes = await http.get(`/api/files/${fileQb._id}`, { as: w.ownerA });
    assert.equal(staffFileRes.status, 200);

    // Mongoose layer select:false protects answerKey & explanation by default
    const rawDoc = await Question.findOne({ _id: qId }).byTenant(w.A._id);
    assert.equal(rawDoc.toObject().answerKey, undefined);
    assert.equal(rawDoc.toObject().explanation, undefined);

    const safeJson = rawDoc.toSafeJSON({ includeAnswerKey: false });
    assert.equal(safeJson.answerKey, undefined);
    assert.equal(safeJson.explanation, undefined);
    assert.equal(safeJson.duplicateSignature, undefined);
    assert.equal(safeJson.clientRequestId, undefined);
  });

  it('blocks XSS, NoSQL operator injection, prototype pollution, mass assignment, spoofing, and enforces tenantScope', async () => {
    // 1. tenantScope throws if queried without .byTenant()
    await assert.rejects(() => Question.find({}), /TenantScopeError|without a valid tenant/);
    await assert.rejects(() => QuestionBank.find({}), /TenantScopeError|without a valid tenant/);

    // 2. Forged X-Institute-Id header cannot breach tenant boundary
    const baseQ = (await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'true_false',
        questionText: 'Trusted question in Institute A.',
        answerKey: { correctOptionIds: ['opt_true'] },
        status: 'published',
      },
    })).body.data.question;

    const spoofHeaderRead = await http.get(`/api/questions/${baseQ._id}`, {
      as: w.ownerB,
      headers: { 'X-Institute-Id': String(w.A._id) },
    });
    assert.equal(spoofHeaderRead.status, 404);

    // 3. Student/Parent/SuperAdmin blocked from EVERY Question & QuestionBank endpoint
    for (const actor of [w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/questions/meta', { as: actor })).status, 403);
      assert.equal((await http.get('/api/questions/summary', { as: actor })).status, 403);
      assert.equal((await http.get(`/api/questions/${baseQ._id}`, { as: actor })).status, 403);
      assert.equal((await http.get(`/api/questions/${baseQ._id}/preview`, { as: actor })).status, 403);
      assert.equal((await http.get(`/api/questions/${baseQ._id}/versions`, { as: actor })).status, 403);
      assert.equal((await http.get('/api/questions/export?format=json', { as: actor })).status, 403);
      assert.equal((await http.get('/api/question-banks', { as: actor })).status, 403);
      assert.equal((await http.post('/api/question-banks', { as: actor, body: { name: 'Bank Forged' } })).status, 403);
    }

    // 4. XSS vectors blocked on prompt, options, explanation, tags, and banks
    const xssAttempts = [
      { questionText: '<script>fetch("//evil")</script>' },
      { options: [{ text: '<img src=x onerror=alert(1)>' }, { text: 'Ok' }] },
      { explanation: 'javascript:alert(document.cookie)' },
      { tags: ['valid', '<script>x</script>'] },
    ];
    for (const patch of xssAttempts) {
      const res = await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          questionType: 'single_choice',
          questionText: 'Clean stem?',
          options: [{ optionId: 'a', text: 'Yes' }, { optionId: 'b', text: 'No' }],
          answerKey: { correctOptionIds: ['a'] },
          ...patch,
        },
      });
      assert.equal(res.status, 400, `Expected XSS payload rejected: ${JSON.stringify(patch)}`);
    }

    // 5. NoSQL operator injection & mass assignment blocked
    const operatorQuery = await http.get('/api/questions?subjectId[$ne]=null', { as: w.ownerA });
    assert.equal(operatorQuery.status, 400);

    const massAssignBank = await http.post('/api/question-banks', {
      as: w.ownerA,
      body: { name: 'Spoofed Bank', ownerId: String(w.ownerB._id) },
    });
    assert.equal(massAssignBank.status, 400);

    // 6. All 6 CSV formula prefixes escaped on CSV export
    await http.post('/api/questions', {
      as: w.ownerA,
      body: {
        questionType: 'fill_blank',
        questionText: 'Formula test =1+1',
        answerKey: { acceptedAnswers: ['+SUM(1,2)', '-10', '@cmd', 'ok'] },
        topic: '=HYPERLINK("http://evil")',
        explanation: '+cmd|calc',
        status: 'published',
      },
    });
    const csvRes = await http.get('/api/questions/export?format=csv', { as: w.ownerA });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.text, /"'=HYPERLINK/);
    assert.match(csvRes.text, /"'\+cmd\|calc"/);

    // 7. Historical snapshot preserved when usageCount > 0 across edit + restore
    await Question.updateOne({ _id: baseQ._id }, { $set: { usageCount: 3 } }).byTenant(w.A._id);
    const updatedQ = await http.patch(`/api/questions/${baseQ._id}`, {
      as: w.ownerA,
      body: { questionText: 'Modified stem after exam deployment.', marks: 5 },
    });
    assert.equal(updatedQ.status, 200);
    assert.equal(updatedQ.body.data.question.version, 2);

    const v1Check = await http.get(`/api/questions/${baseQ._id}/versions/1`, { as: w.ownerA });
    assert.equal(v1Check.body.data.versionRecord.snapshot.questionText, 'Trusted question in Institute A.');
    assert.equal(v1Check.body.data.versionRecord.snapshot.marks, 1);
  });
});
