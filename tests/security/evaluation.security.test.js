// tests/security/evaluation.security.test.js
// Module 31 Sprint 09 — Security Hardening: Tenant Isolation, Release Policies, No Answer-Key Exposure,
// Marks/XSS Tampering, Concurrency Deduplication & Immutable Submitted Responses.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentAttempt = src('models/AssessmentAttempt');
const AssessmentEvaluation = src('models/AssessmentEvaluation');
const AssessmentQuestion = src('models/AssessmentQuestion');
const AssessmentResponse = src('models/AssessmentResponse');
const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Question = src('models/Question');
const QuestionEvaluation = src('models/QuestionEvaluation');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let subjectSec;
let batchA1;
let stu1;
let stu2;
let stu2User;
let unassignedTutor;
let unrelatedParentUser;
let qMcq;
let qEssay;

const SECRET_ANS_SENTINEL = 'HIDDEN_KEY_3199';
const SECRET_EXP_SENTINEL = 'HIDDEN_EXPLANATION_3199';

const assertNoSecrets = (payload, label) => {
  const s = JSON.stringify(payload);
  for (const token of [SECRET_ANS_SENTINEL, SECRET_EXP_SENTINEL, 'snapshotAnswerKey', 'correctOptionIds', 'snapshotExplanation']) {
    assert.equal(s.includes(token), false, `Leaked "${token}" in ${label}`);
  }
};

describe('Module 31 Sprint 09 — Evaluation Security, Tenant/Role ACLs, Release Gating & Concurrency', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentAttempt,
      AssessmentEvaluation,
      AssessmentQuestion,
      AssessmentResponse,
      Batch,
      Parent,
      Question,
      QuestionEvaluation,
      Student,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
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

    [subjectSec, stu1, stu2, stu2User, unassignedTutor, unrelatedParentUser] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Security Evaluation', subjectCode: 'SEC319', createdBy: w.ownerA._id }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3109A',
        firstName: 'Zoya',
        lastName: 'Khan',
        email: 'zoya3109@test.local',
        phone: '9876503191',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-3109B',
        firstName: 'Rohan',
        lastName: 'Sethi',
        email: 'rohan3109@test.local',
        phone: '9876503192',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      f.createUser(w.A._id, 'student'),
      f.createUser(w.A._id, 'teacher'),
      f.createUser(w.A._id, 'parent'),
    ]);

    const otherPar = await Parent.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      firstName: 'Alt',
      lastName: 'Parent',
      email: 'altpar3109@test.local',
      phone: '9876503199',
      linkedUserId: unrelatedParentUser._id,
      status: 'active',
      createdBy: w.ownerA._id,
    });
    const ownPar = await Parent.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      firstName: 'Zoya',
      lastName: 'Parent',
      email: 'zoyapar3109@test.local',
      phone: '9876503197',
      linkedUserId: w.parentA1._id,
      status: 'active',
      createdBy: w.ownerA._id,
    });
    const otherTutorProfile = await Tutor.create({
      instituteId: w.A._id,
      tutorCode: 'TUT-3109U',
      firstName: 'Other',
      lastName: 'Tutor',
      email: 'othertut3109@test.local',
      linkedUserId: unassignedTutor._id,
      status: 'active',
    });

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu1._id } }),
      User.updateOne({ _id: stu2User._id }, { $set: { linkedStudentId: stu2._id } }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: stu2._id,
        parentId: otherPar._id,
        relationshipType: 'MOTHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: stu1._id,
        parentId: ownPar._id,
        relationshipType: 'FATHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: otherTutorProfile._id,
        branchId: w.a2._id,
        assignedBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Sec Eval Batch',
      batchCode: 'SEB-3109',
      students: [
        { studentId: stu1._id, enrolledBy: w.ownerA._id },
        { studentId: stu2._id, enrolledBy: w.ownerA._id },
      ],
      createdBy: w.ownerA._id,
    });

    qMcq = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectSec._id),
          questionType: 'single_choice',
          questionText: 'Hidden choice?',
          options: [
            { optionId: SECRET_ANS_SENTINEL, text: 'Right Answer' },
            { optionId: 'WRONG_99', text: 'Wrong Answer' },
          ],
          answerKey: { correctOptionIds: [SECRET_ANS_SENTINEL] },
          explanation: SECRET_EXP_SENTINEL,
          marks: 4,
          status: 'published',
        },
      })
    ).body.data.question;

    qEssay = (
      await http.post('/api/questions', {
        as: w.ownerA,
        body: {
          subjectId: String(subjectSec._id),
          questionType: 'descriptive',
          questionText: 'Discuss theorem.',
          answerKey: { rubric: 'Proof steps' },
          marks: 6,
          status: 'published',
        },
      })
    ).body.data.question;
  });

  const startSaveSubmit = async ({ questions = [qMcq, qEssay], releasePolicy = 'immediate' } = {}) => {
    const asm = (
      await http.post('/api/assessments', {
        as: w.ownerA,
        body: {
          branchId: String(w.a1._id),
          subjectId: String(subjectSec._id),
          batchIds: [String(batchA1._id)],
          title: `Security Exam (${releasePolicy})`,
          durationMinutes: 20,
          passingMarks: 2,
          resultReleasePolicy: releasePolicy,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 60 * 60000).toISOString(),
        },
      })
    ).body.data.assessment;
    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.ownerA,
      body: { items: questions.map((q) => ({ questionId: q._id })) },
    });
    await http.post(`/api/assessments/${asm._id}/publish`, { as: w.ownerA, body: {} });

    const startRes = await http.post(`/api/assessment-attempts/assessments/${asm._id}/start`, {
      as: w.studentA1,
      body: {},
    });
    const attemptId = startRes.body.data.attempt._id;
    const rightOpt = startRes.body.data.questions.find((q) => q.questionId === String(qMcq._id)).options.find((o) => o.text === 'Right Answer');

    const items = [{ questionId: String(qMcq._id), response: { selectedOptionIds: [rightOpt.optionId] } }];
    if (questions.some((q) => String(q._id) === String(qEssay._id))) {
      items.push({ questionId: String(qEssay._id), response: { textResponse: 'Immutable essay body.' } });
    }
    await http.post(`/api/assessment-attempts/${attemptId}/responses/batch`, { as: w.studentA1, body: { items } });
    await http.post(`/api/assessment-attempts/${attemptId}/submit`, { as: w.studentA1, body: {} });
    return { asm, attemptId };
  };

  it('auto-evaluates immediately on Module 30 submit, handles concurrent evaluation safely, enforces release policies & blocks answer-key exposure', async () => {
    // Immediate MCQ-only exam becomes readable automatically right after submitAttempt
    const imm = await startSaveSubmit({ questions: [qMcq], releasePolicy: 'immediate' });
    const autoEval = await AssessmentEvaluation.findOne({ attemptId: imm.attemptId }).byTenant(w.A._id).lean();
    assert.ok(autoEval);
    assert.equal(autoEval.evaluationStatus, 'evaluated');
    assert.equal(autoEval.totalMarks, 4);

    // Concurrent staff evaluation triggers stay strictly deduplicated -> still 1 record
    const race = await Promise.all([
      http.post(`/api/evaluations/attempts/${imm.attemptId}/evaluate`, { as: w.ownerA, body: {} }),
      http.post(`/api/evaluations/attempts/${imm.attemptId}/evaluate`, { as: w.ownerA, body: {} }),
    ]);
    assert.ok(race.every((r) => [200, 201].includes(r.status)));
    assert.equal(await AssessmentEvaluation.countDocuments({ attemptId: imm.attemptId }).byTenant(w.A._id), 1);

    // Student & guardian read released evaluation without any key/explanation leaks even with ?includeAnswerKey=true
    const stuView = await http.get(`/api/evaluations/attempts/${imm.attemptId}?includeAnswerKey=true`, { as: w.studentA1 });
    assert.equal(stuView.status, 200);
    assertNoSecrets(stuView.body, 'student evaluation');

    // Manual release policy keeps student/parent blocked even after evaluation completion
    const man = await startSaveSubmit({ questions: [qMcq], releasePolicy: 'manual' });
    assert.equal((await http.get(`/api/evaluations/attempts/${man.attemptId}`, { as: w.studentA1 })).status, 403);
    assert.equal((await http.get(`/api/evaluations/attempts/${man.attemptId}`, { as: w.parentA1 })).status, 403);

    // After_close blocks while exam active, unlocks once closed
    const afterClose = await startSaveSubmit({ questions: [qMcq], releasePolicy: 'after_close' });
    assert.equal((await http.get(`/api/evaluations/attempts/${afterClose.attemptId}`, { as: w.studentA1 })).status, 403);
    await http.post(`/api/assessments/${afterClose.asm._id}/close`, { as: w.ownerA, body: {} });
    assert.equal((await http.get(`/api/evaluations/attempts/${afterClose.attemptId}`, { as: w.studentA1 })).status, 200);
  });

  it('enforces cross-tenant, cross-student, wrong-branch, unassigned-tutor & payload tampering protections and keeps submitted responses immutable', async () => {
    const { attemptId } = await startSaveSubmit({ questions: [qMcq, qEssay], releasePolicy: 'immediate' });

    // Cross-tenant Owner B & Admin B1 blocked everywhere (404)
    for (const outsider of [w.ownerB, w.adminB1]) {
      assert.equal((await http.get(`/api/evaluations/attempts/${attemptId}`, { as: outsider })).status, 404);
      assert.equal((await http.post(`/api/evaluations/attempts/${attemptId}/evaluate`, { as: outsider, body: {} })).status, 404);
      assert.equal(
        (
          await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qEssay._id}/manual`, {
            as: outsider,
            body: { awardedMarks: 5 },
          })
        ).status,
        404
      );
      assert.equal((await http.post(`/api/evaluations/attempts/${attemptId}/finalize`, { as: outsider, body: {} })).status, 404);
    }

    // Wrong branch Admin A2 & unassigned Tutor cannot grade or trigger
    for (const actor of [w.adminA2, unassignedTutor]) {
      assert.equal((await http.post(`/api/evaluations/attempts/${attemptId}/evaluate`, { as: actor, body: {} })).status, 404);
      assert.equal(
        (
          await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qEssay._id}/manual`, {
            as: actor,
            body: { awardedMarks: 5 },
          })
        ).status,
        404
      );
    }

    // Peer student2, unrelated parent, studentA1 & superAdmin denied staff routes
    assert.equal((await http.get(`/api/evaluations/attempts/${attemptId}`, { as: stu2User })).status, 404);
    assert.equal((await http.get(`/api/evaluations/attempts/${attemptId}`, { as: unrelatedParentUser })).status, 404);
    assert.equal((await http.get('/api/evaluations/manual-queue', { as: w.studentA1 })).status, 403);
    assert.equal((await http.get('/api/evaluations/manual-queue', { as: w.superAdmin })).status, 403);
    assert.equal(
      (
        await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qEssay._id}/manual`, {
          as: w.studentA1,
          body: { awardedMarks: 6 },
        })
      ).status,
      403
    );

    // Reject forged marks/totals, XSS feedback & missing re-eval reason
    assert.equal(
      (await http.post(`/api/evaluations/attempts/${attemptId}/evaluate`, { as: w.ownerA, body: { totalMarks: 100 } })).status,
      400
    );
    assert.equal(
      (
        await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qEssay._id}/manual`, {
          as: w.ownerA,
          body: { awardedMarks: 5, feedback: '<script>alert(1)</script>' },
        })
      ).status,
      400
    );
    assert.equal(
      (await http.post(`/api/evaluations/attempts/${attemptId}/re-evaluate`, { as: w.ownerA, body: { reason: 'ok' } })).status,
      400
    );

    // Complete manual grading & verify original AssessmentResponse payload remains 100% immutable
    await http.put(`/api/evaluations/attempts/${attemptId}/questions/${qEssay._id}/manual`, {
      as: w.ownerA,
      body: { awardedMarks: 5, feedback: 'Good effort', isDraft: false },
    });
    await http.post(`/api/evaluations/attempts/${attemptId}/finalize`, { as: w.ownerA, body: {} });

    const origEssayResp = await AssessmentResponse.findOne({ attemptId, questionId: qEssay._id }).byTenant(w.A._id).lean();
    assert.equal(origEssayResp.responsePayload.textResponse, 'Immutable essay body.');
    const origMcqResp = await AssessmentResponse.findOne({ attemptId, questionId: qMcq._id }).byTenant(w.A._id).lean();
    assert.deepEqual(origMcqResp.responsePayload.selectedOptionIds, [SECRET_ANS_SENTINEL]);
  });
});
