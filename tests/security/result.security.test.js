// tests/security/result.security.test.js
// Module 33 Sprint 09 — Security Hardening (Tenant/Branch/Batch Isolation, Unpublished Secrecy,
// Marks Tampering Defense, CSV Formula Injection Guard, XSS Filtering & Module 25 Notification Dispatch).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Notification = src('models/Notification');
const Parent = src('models/Parent');
const Assessment = src('models/Assessment');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');
const { initNotificationHooks } = src('services/notificationDispatcher.service');

let http;
let w;
let unsubHooks;
let parentDoc;
let childDoc;
let batchA1;
let resFinalized;

describe('Module 33 Sprint 09 — Result Management Security, Export & Notifications', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Notification,
      Parent,
      Result,
      ResultAuditHistory,
      Student,
      StudentGuardian,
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

    const [p, s1] = await Promise.all([
      f.createParent(w.A._id, { firstName: 'Ritu', lastName: 'Sharma', phone: '9876503390' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: '=CMD()', lastName: 'Sharma', admissionNumber: 'ADM-3391' }),
    ]);
    parentDoc = p;
    childDoc = s1;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: childDoc._id } }),
      http.post(`/api/parents/${parentDoc._id}/account-link`, {
        as: w.ownerA,
        body: { userId: String(w.parentA1._id) },
      }),
      f.createGuardianLink(w.A._id, childDoc._id, parentDoc._id, { relationshipType: 'MOTHER', isPrimary: true }),
    ]);

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Alpha 339',
      batchCode: 'ALP-339',
      students: [{ studentId: childDoc._id }],
      status: 'active',
      createdBy: w.ownerA._id,
    });

    const aId = (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Security test assessment', createdBy: w.ownerA._id }))._id;
    resFinalized = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batchA1._id,
      assessmentId: aId,
      studentId: childDoc._id,
      sourceType: 'assessment',
      sourceKey: `a:${aId}:sec`,
      title: 'Security Exam',
      obtainedMarks: 75,
      maximumMarks: 100,
      percentage: 75,
      passed: true,
      grade: 'B+',
      teacherFeedback: '=2+3 formula injection check',
      status: 'finalized',
      finalizedAt: new Date(),
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('dispatches Module 25 notifications on publish & amendment to student and linked parent without cross-tenant leaks', async () => {
    const pub = await http.post(`/api/results/${resFinalized._id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pub.status, 200);
    assert.match(String(pub.headers.get('cache-control') || ''), /no-store/i);

    const notifsStu = await Notification.find({
      recipientUserId: w.studentA1._id,
      'metadata.resultId': String(resFinalized._id),
    })
      .byTenant(w.A._id)
      .lean();
    assert.equal(notifsStu.length, 1);
    assert.match(notifsStu[0].title, /Result Published/);

    const notifsPar = await Notification.find({
      recipientUserId: w.parentA1._id,
      'metadata.resultId': String(resFinalized._id),
    })
      .byTenant(w.A._id)
      .lean();
    assert.equal(notifsPar.length, 1);

    const corr = await http.post(`/api/results/${resFinalized._id}/correct`, {
      as: w.ownerA,
      body: { obtainedMarks: 80, reason: 'Added missed step mark' },
    });
    assert.equal(corr.status, 200);

    const allStuNotifs = await Notification.find({ recipientUserId: w.studentA1._id })
      .byTenant(w.A._id)
      .lean();
    assert.equal(allStuNotifs.length, 2);
  });

  it('blocks cross-tenant access, out-of-branch admin access, and unauthorized student/parent mutations', async () => {
    // Institute B owner sees nothing and gets 404
    const bList = await http.get('/api/results', { as: w.ownerB });
    assert.equal(bList.status, 200);
    assert.equal(bList.body.data.items.length, 0);
    assert.equal((await http.get(`/api/results/${resFinalized._id}`, { as: w.ownerB })).status, 404);
    assert.equal((await http.post(`/api/results/${resFinalized._id}/publish`, { as: w.ownerB, body: {} })).status, 404);
    assert.equal((await http.get(`/api/results/${resFinalized._id}/audit-history`, { as: w.ownerB })).status, 404);

    // Branch A2 admin has no access to Branch A1 result (404)
    assert.equal((await http.get(`/api/results/${resFinalized._id}`, { as: w.adminA2 })).status, 404);

    // Student and Parent blocked from mutations, audit history, and exports
    assert.equal((await http.post(`/api/results/${resFinalized._id}/publish`, { as: w.studentA1, body: {} })).status, 403);
    assert.equal((await http.post(`/api/results/${resFinalized._id}/correct`, {
      as: w.studentA1,
      body: { obtainedMarks: 100, reason: 'Tampering attempt' },
    })).status, 403);
    assert.equal((await http.get(`/api/results/${resFinalized._id}/audit-history`, { as: w.studentA1 })).status, 403);
    assert.equal((await http.get('/api/results/export?format=csv', { as: w.studentA1 })).status, 403);
    assert.equal((await http.get('/api/results/export?format=csv', { as: w.parentA1 })).status, 403);
  });

  it('neutralizes CSV formula injection and blocks dangerous XSS payloads on corrections', async () => {
    const csvRes = await http.get('/api/results/export?format=csv', { as: w.ownerA });
    assert.equal(csvRes.status, 200);
    assert.match(String(csvRes.headers.get('content-type') || ''), /text\/csv/i);
    assert.equal(csvRes.text.includes("'=CMD()"), true);
    assert.equal(csvRes.text.includes("'=2+3 formula injection check"), true);

    const xssRes = await http.post(`/api/results/${resFinalized._id}/correct`, {
      as: w.ownerA,
      body: { obtainedMarks: 78, reason: '<script>alert(1)</script>Audit override' },
    });
    assert.equal(xssRes.status, 400);

    // Out-of-bounds marks tampering (> maximumMarks) rejected cleanly
    const overMarks = await http.post(`/api/results/${resFinalized._id}/correct`, {
      as: w.ownerA,
      body: { obtainedMarks: 150, reason: 'Invalid mark tampering attempt' },
    });
    assert.equal(overMarks.status, 400);
  });
});
