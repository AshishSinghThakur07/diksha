// tests/security/assessment.security.test.js
// Module 29 Sprint 09 — Security Hardening (Tenant Isolation, RBAC, Key Secrecy, Notifications, Snapshot Lock & XSS).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Assessment = src('models/Assessment');
const AssessmentQuestion = src('models/AssessmentQuestion');
const Batch = src('models/Batch');
const Notification = src('models/Notification');
const Parent = src('models/Parent');
const Question = src('models/Question');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;
let subjectPhy;
let batchA1;
let studentDoc;
let parentDoc;
let tutorProfile;
let secretQ;

describe('Module 29 Sprint 09 — Assessment Security, RBAC & Notification Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Assessment,
      AssessmentQuestion,
      Batch,
      Notification,
      Parent,
      Question,
      Student,
      StudentGuardian,
      Subject,
      Tutor,
      TutorBranchAssignment,
      User
    );
    unsubHooks = initNotificationHooks();
    http = await api.start();
  });

  after(async () => {
    if (unsubHooks) unsubHooks();
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    [subjectPhy, tutorProfile, studentDoc, parentDoc] = await Promise.all([
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      Tutor.create({
        instituteId: w.A._id,
        tutorCode: 'TUT-2909',
        firstName: 'Alok',
        lastName: 'Sen',
        email: 'alok29@test.local',
        linkedUserId: w.tutorA1._id,
        status: 'active',
      }),
      Student.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        admissionNumber: 'STU-2909',
        firstName: 'Neha',
        lastName: 'Roy',
        email: 'neha2909@test.local',
        phone: '9876543299',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
      Parent.create({
        instituteId: w.A._id,
        branchId: w.a1._id,
        firstName: 'Raj',
        lastName: 'Roy',
        email: 'raj2909@test.local',
        phone: '9876543288',
        linkedUserId: w.parentA1._id,
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: studentDoc._id } }),
      TutorBranchAssignment.create({
        instituteId: w.A._id,
        tutorId: tutorProfile._id,
        branchId: w.a1._id,
        assignedBy: w.ownerA._id,
      }),
      StudentGuardian.create({
        instituteId: w.A._id,
        studentId: studentDoc._id,
        parentId: parentDoc._id,
        relationshipType: 'FATHER',
        status: 'active',
        createdBy: w.ownerA._id,
      }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Alpha Batch',
      batchCode: 'ALP-1',
      tutors: [{ tutorId: tutorProfile._id, assignedBy: w.ownerA._id }],
      students: [{ studentId: studentDoc._id, enrolledBy: w.ownerA._id }],
      createdBy: w.ownerA._id,
    });

    secretQ = (await http.post('/api/questions', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        questionType: 'single_choice',
        questionText: 'Planck constant symbol?',
        options: [{ optionId: 'o1', text: 'h' }, { optionId: 'o2', text: 'k' }],
        answerKey: { correctOptionIds: ['o1'] },
        explanation: 'Represented by lowercase h.',
        marks: 4,
        status: 'published',
      },
    })).body.data.question;
  });

  it('blocks XSS, SuperAdmin, unauthorized mutations, key exposure & cross-tenant access while emitting assessment notifications', async () => {
    // 1. Block XSS payload
    const xssRes = await http.post('/api/assessments', {
      as: w.ownerA,
      body: {
        branchId: String(w.a1._id),
        batchIds: [String(batchA1._id)],
        title: 'Bad <script>alert(1)</script> Exam',
      },
    });
    assert.equal(xssRes.status, 400);

    // 2. SuperAdmin strictly forbidden
    assert.equal((await http.get('/api/assessments', { as: w.superAdmin })).status, 403);
    assert.equal((await http.post('/api/assessments', { as: w.superAdmin, body: { title: 'Platform Bypass' } })).status, 403);

    // 3. Create & populate valid assessment in branch a1
    const asm = (await http.post('/api/assessments', {
      as: w.tutorA1,
      body: {
        branchId: String(w.a1._id),
        subjectId: String(subjectPhy._id),
        batchIds: [String(batchA1._id)],
        title: 'Quantum Basics Assessment',
        durationMinutes: 30,
      },
    })).body.data.assessment;

    await http.post(`/api/assessments/${asm._id}/questions`, {
      as: w.tutorA1,
      body: { items: [{ questionId: secretQ._id }] },
    });

    // Publish triggers notifications to enrolled student + linked parent
    const pubRes = await http.post(`/api/assessments/${asm._id}/publish`, { as: w.tutorA1, body: {} });
    assert.equal(pubRes.status, 200);

    const notifs = await Notification.find({ category: 'assessment' }).byTenant(w.A._id).lean();
    const recipientIds = new Set(notifs.map((n) => String(n.recipientUserId)));
    assert.ok(recipientIds.has(String(w.studentA1._id)), 'Enrolled student should receive assessment notification');
    assert.ok(recipientIds.has(String(w.parentA1._id)), 'Linked parent should receive assessment notification');

    // 4. Student and Parent read paper WITHOUT ever receiving snapshotAnswerKey or snapshotExplanation
    for (const learnerActor of [w.studentA1, w.parentA1]) {
      const detail = await http.get(`/api/assessments/${asm._id}?includeAnswerKey=true`, { as: learnerActor });
      assert.equal(detail.status, 200);
      assert.equal(detail.body.data.includeAnswerKey, false);
      assert.equal(detail.body.data.questions[0].snapshotAnswerKey, undefined);
      assert.equal(detail.body.data.questions[0].snapshotExplanation, undefined);

      // Blocked from mutating / closing / archiving / revising
      assert.equal((await http.patch(`/api/assessments/${asm._id}`, { as: learnerActor, body: { title: 'Hacked' } })).status, 403);
      assert.equal((await http.post(`/api/assessments/${asm._id}/close`, { as: learnerActor })).status, 403);
      assert.equal((await http.post(`/api/assessments/${asm._id}/revision`, { as: learnerActor, body: {} })).status, 403);
    }

    // 5. Branch Admin for branch a2 blocked from branch a1 assessment
    assert.equal((await http.patch(`/api/assessments/${asm._id}`, { as: w.adminA2, body: { title: 'Steal' } })).status, 403);

    // 6. Cross-institute blocked even with forged header
    assert.equal(
      (await http.get(`/api/assessments/${asm._id}`, {
        as: w.ownerB,
        headers: { 'X-Institute-Id': String(w.A._id) },
      })).status,
      404
    );
  });

  it('verifies no dangerouslySetInnerHTML in Module 29 frontend components or pages', () => {
    for (const relDir of ['client/src/components/assessments', 'client/src/pages/assessments']) {
      const fullDir = path.resolve(__dirname, '../..', relDir);
      const files = fs.readdirSync(fullDir).filter((f) => f.endsWith('.jsx'));
      assert.ok(files.length >= 1);
      for (const file of files) {
        const srcCode = fs.readFileSync(path.join(fullDir, file), 'utf8');
        assert.ok(!srcCode.includes('dangerouslySetInnerHTML'), `Unsafe dangerouslySetInnerHTML in ${file}`);
      }
    }
  });
});
