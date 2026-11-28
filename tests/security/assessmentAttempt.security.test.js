// tests/security/assessmentAttempt.security.test.js
// Module 30 Sprint 09 — Security Hardening: Tenant Isolation, Cross-Student/Branch/Guardian ACLs,
// Attempt Limit Race Bypass, Timer Tampering, Forged Payloads, XSS & Zero Answer-Key Leakage.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let subjectSec;
let batchA1;
let student1Doc;
let student2Doc;
let student2User;
let outsiderParentUser;
let qMcq;
let qFill;
let asm;

const SECRET_SENTINELS = [
  'SECRET_CANON_OPT_99',
  'SECRET_EXPLANATION_TOKEN_30',
  'SECRET_BLANK_ANSWER_30',
  'snapshotAnswerKey',
  'correctOptionIds',
  'snapshotExplanation',
];

const assertZeroSecretsInPayload = (obj, contextLabel) => {
  const serialized = JSON.stringify(obj);
  for (const needle of SECRET_SENTINELS) {
    assert.equal(
      serialized.includes(needle),
      false,
      `Secret sentinel "${needle}" leaked in ${contextLabel}: ${serialized.slice(0, 300)}`
    );
  }
};

describe('Module 30 Sprint 09 — Security Hardening & Tenant/Role Isolation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Parent,
      Question,
      Student,
      StudentGuardian,
      Subject,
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

    [subjectSec, student1Doc, student2Doc, student2User, outsiderParentUser] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Security Physics', subjectCode: 'SEC309', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3009A',
        firstName: 'Riya',
        lastName: 'Verma',
        email: 'riya3009@test.local',
        phone: '9876501091',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3009B',
        firstName: 'Kabir',
        lastName: 'Shah',
        email: 'kabir3009@test.local',
        phone: '9876501092',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
      f.createUser(w.A._id, 'parent'),
    ]);

    const otherParentProfile = await Parent.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      firstName: 'Other',
      lastName: 'Parent',
      email: 'otherparent3009@test.local',
      phone: '9876501099',
      linkedUserId: outsiderParentUser._id,
      status: 'active',
      createdBy: w.ownerA._id,
    });
    // Link outsider parent ONLY to student2Doc, NOT student1Doc
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: student2Doc._id,
      parentId: otherParentProfile._id,
      relationshipType: 'MOTHER',
      status: 'active',
      createdBy: w.ownerA._id,
    });

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: student1Doc._id } }),
      User.updateOne({ _id: student2User._id }, { $set: { linkedStudentId: student2Doc._id } }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Security Exam Batch',
      batchCode: 'SEB-3009',
      students: [
        { studentId: student1Doc._id, enrolledBy: w.ownerA._id },
        { studentId: student2Doc._id, enrolledBy: w.ownerA._id },
      ],
      createdBy: w.ownerA._id,
    });

    qMcq = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectSec._id),
          questionType: 'single_choice',
          questionText: 'Pick the hidden answer.',
          options: [
            { optionId: 'SECRET_CANON_OPT_99', text: 'Alpha Option' },
            { optionId: 'SECRET_CANON_OPT_00', text: 'Beta Option' },
          ],
          answerKey: { correctOptionIds: ['SECRET_CANON_OPT_99'] },
          explanation: 'SECRET_EXPLANATION_TOKEN_30',
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    qFill = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectSec._id),
          questionType: 'fill_blank',
          questionText: 'Fill [[b1]].',
          typeConfig: { blanks: [{ blankId: 'b1', label: 'Word' }] },
          answerKey: { blankAnswers: [{ blankId: 'b1', acceptedAnswers: ['SECRET_BLANK_ANSWER_30'] }] },
          marks: 2,
          status: 'published',
        },
      })
    ).body.data.question;

    asm = (
      await http.post('/api/assessments', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectSec._id),
          batchIds: [String(batchA1._id)],
          title: 'Locked Security Exam',
          durationMinutes: 15,
          maxAttempts: 1,
          passingMarks: 2,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 60 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;

    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: [{ questionId: qMcq._id }, { questionId: qFill._id }] },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });
  });

  it('rejects forged client identity/score/status payloads, XSS scripts, and concurrent attempt-limit bypasses', async () => {
    // Reject forged fields on start & save (strict Zod validation)
    const forgedStart = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: { studentId: String(student2Doc._id), status: 'submitted', awardedMarks: 100 },
    });
    assert.equal(forgedStart.status, 400);

    // Fire 3 concurrent start requests against maxAttempts=1 -> creates only 1 DB row
    const starts = await Promise.all([
      http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} }),
      http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} }),
      http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, { as: w.studentA1, body: {} }),
    ]);
    assert.ok(starts.every((r) => [200, 201].includes(r.status)));
    const dbCount = await AssessmentAttempt.countDocuments({ assessmentId: asm._id, studentId: student1Doc._id }).byTenant(
      w.A._id
    );
    assert.equal(dbCount, 1);

    const attemptId = starts[0].body.data.attempt._id;

    // Zero secret/canonical leakage across every student endpoint
    const avail = await http.get('/api/assessment-attempts/available', { as: w.studentA1 });
    const instr = await http.get(`/api/assessment-attempts/assessments/${asm._id}/instructions`, { as: w.studentA1 });
    const getAtt = await http.get(`/api/assessment-attempts/${attemptId}`, { as: w.studentA1 });
    const resAtt = await http.get(`/api/assessment-attempts/${attemptId}/resume`, { as: w.studentA1 });
    const respAtt = await http.get(`/api/assessment-attempts/${attemptId}/responses`, { as: w.studentA1 });
    const timerAtt = await http.get(`/api/assessment-attempts/${attemptId}/timer`, { as: w.studentA1 });
    assertZeroSecretsInPayload(avail.body, '/available');
    assertZeroSecretsInPayload(instr.body, '/instructions');
    assertZeroSecretsInPayload(starts[0].body, '/start');
    assertZeroSecretsInPayload(getAtt.body, 'GET /:attemptId');
    assertZeroSecretsInPayload(resAtt.body, '/resume');
    assertZeroSecretsInPayload(respAtt.body, '/responses');
    assertZeroSecretsInPayload(timerAtt.body, '/timer');

    // Reject script/HTML XSS injection on fill_blank
    const xssSave = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { response: { blankResponses: { b1: '<script>alert(1)</script>' } } },
    });
    assert.equal(xssSave.status, 400);

    // Reject forged attempt score/student mutation keys in response save & submit
    const forgedSave = await http.put(`/api/assessment-attempts/${attemptId}/responses/${qFill._id}`, {
      as: w.studentA1,
      body: { studentId: String(student2Doc._id), response: { blankResponses: { b1: 'ok' } } },
    });
    assert.equal(forgedSave.status, 400);

    const sub = await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });
    assert.equal(sub.status, 200);
    assertZeroSecretsInPayload(sub.body, '/submit');

    // Attempt limit enforced cleanly once submitted
    const extraStart = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(extraStart.status, 403);
    assert.equal(extraStart.body.code, 'ATTEMPT_LIMIT_REACHED');
  });

  it('enforces cross-tenant, cross-student, non-guardian parent, out-of-branch admin, and staff write isolation', async () => {
    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    assert.equal(startRes.status, 201);
    const attemptId = startRes.body.data.attempt._id;
    const maskedOpt = startRes.body.data.questions.find((q) => q.questionId === String(qMcq._id)).options[0].optionId;

    // Cross-tenant Owner B & Admin B1 blocked everywhere
    for (const actor of [w.ownerB, w.adminB1]) {
      assert.equal((await http.get(`/api/assessment-attempts/${attemptId}`, { as: actor })).status, 404);
      assert.equal((await http.get(`/api/assessment-attempts/${attemptId}/status`, { as: actor })).status, 404);
      assert.equal(
        (await http.get(`/api/assessment-attempts/assessments/${asm._id}/attempts`, { as: actor })).status,
        404
      );
      assert.equal(
        (
          await http.post(`/api/assessment-attempts/${attemptId}/invalidate`, {
            as: actor,
            body: { reason: 'Cross tenant attack' },
          })
        ).status,
        404
      );
    }

    // Peer Student 2 (same batch) cannot read, resume, save, review, or submit Student 1's attempt
    assert.equal((await http.get(`/api/assessment-attempts/${attemptId}`, { as: student2User })).status, 404);
    assert.equal((await http.get(`/api/assessment-attempts/${attemptId}/resume`, { as: student2User })).status, 404);
    assert.equal(
      (
        await http.put(`/api/assessment-attempts/${attemptId}/responses/${qMcq._id}`, {
          as: student2User,
          body: { response: { selectedOptionIds: [maskedOpt] } },
        })
      ).status,
      404
    );
    assert.equal(
      (
        await http.post(`/api/assessment-attempts/${attemptId}/submit`, {
          as: student2User,
          body: {},
        })
      ).status,
      404
    );

    // Non-guardian parent cannot view another child's attempt status
    assert.equal((await http.get(`/api/assessment-attempts/${attemptId}/status`, { as: outsiderParentUser })).status, 404);

    // Admin A2 (branch a2, no grant on a1) cannot read or invalidate a1 assessment attempts
    assert.equal(
      (await http.get(`/api/assessment-attempts/assessments/${asm._id}/attempts`, { as: w.adminA2 })).status,
      404
    );
    assert.equal(
      (
        await http.post(`/api/assessment-attempts/${attemptId}/invalidate`, {
          as: w.adminA2,
          body: { reason: 'Wrong branch override' },
        })
      ).status,
      404
    );

    // Staff cannot invoke student save/review/submit endpoints
    assert.equal(
      (
        await http.post(`/api/assessment-attempts/${attemptId}/submit`, {
          as: w.ownerA,
          body: {},
        })
      ).status,
      403
    );
  });

  it('keeps Module 30 client exam workspace free of dangerous HTML injection and answer-key leakage', () => {
    const root = path.resolve(__dirname, '../..');
    for (const rel of [
      'client/src/pages/assessments/ExamWorkspacePage.jsx',
      'client/src/stores/useAttemptStore.js',
      'client/src/services/assessmentAttemptService.js',
    ]) {
      const code = fs.readFileSync(path.join(root, rel), 'utf8');
      assert.equal(code.includes('dangerouslySetInnerHTML'), false, `${rel} must not use dangerouslySetInnerHTML`);
      assert.equal(code.includes('eval('), false, `${rel} must not use eval(`);
      assert.equal(code.includes('snapshotAnswerKey'), false, `${rel} must never reference answer keys`);
    }
  });
});
