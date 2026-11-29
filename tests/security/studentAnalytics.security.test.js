// tests/security/studentAnalytics.security.test.js
// Module 34 Sprint 09 — Analytics Privacy, Cache Isolation, Invalidation, Query Spoofing & Tenant Isolation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const StudentAnalyticsSnapshot = src('models/StudentAnalyticsSnapshot');
const StudentGuardian = src('models/StudentGuardian');
const Tutor = src('models/Tutor');
const TutorBranchAssignment = src('models/TutorBranchAssignment');
const User = src('models/User');

let http;
let w;
let parentDoc;
let guardianLink;
let childDoc;
let peerDoc;
let draftResult;
let finalizedResult;

describe('Module 34 Sprint 09 — Student Analytics Security & Cache Integrity', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch,
      Parent,
      Result,
      ResultAuditHistory,
      Student,
      StudentAnalyticsSnapshot,
      StudentGuardian,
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

    const [pDoc, s1, s2] = await Promise.all([
      f.createParent(w.A._id, { firstName: 'Anil', lastName: 'Das', phone: '9876503490' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Rohan', lastName: 'Das', admissionNumber: 'ADM-3491' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Peer', lastName: 'Verma', admissionNumber: 'ADM-3492' }),
    ]);
    parentDoc = pDoc;
    childDoc = s1;
    peerDoc = s2;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: childDoc._id } }),
      http.post(`/api/parents/${parentDoc._id}/account-link`, {
        as: w.ownerA,
        body: { userId: String(w.parentA1._id) },
      }),
    ]);
    guardianLink = await f.createGuardianLink(w.A._id, childDoc._id, parentDoc._id, {
      relationshipType: 'FATHER',
      isPrimary: true,
    });

    draftResult = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      studentId: childDoc._id,
      sourceType: 'assessment',
      sourceKey: 'sec-draft',
      title: 'Hidden Draft Exam',
      obtainedMarks: 50,
      maximumMarks: 100,
      percentage: 50,
      passed: true,
      status: 'draft',
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
    assert.ok(draftResult._id);

    finalizedResult = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      studentId: childDoc._id,
      sourceType: 'assessment',
      sourceKey: 'sec-fin',
      title: 'Finalized Exam',
      obtainedMarks: 80,
      maximumMarks: 100,
      percentage: 80,
      passed: true,
      status: 'finalized',
      finalizedAt: new Date(),
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('prevents staff cache bleed into student/parent views and invalidates cache on publish & amendment', async () => {
    // 1. Staff views finalizedResult first -> creates staff snapshot cache (averagePercentage = 80)
    const staffFirst = await http.get(`/api/student-analytics/students/${childDoc._id}`, { as: w.ownerA });
    assert.equal(staffFirst.status, 200);
    assert.equal(staffFirst.body.data.overview.officialOverview.averagePercentage, 80);

    // 2. Student calls /me -> must NOT hit staff cache and must see 0 official published results!
    const stuFirst = await http.get('/api/student-analytics/me', { as: w.studentA1 });
    assert.equal(stuFirst.status, 200);
    assert.equal(stuFirst.body.data.cacheHit, false);
    assert.equal(stuFirst.body.data.overview.officialOverview.completedResultsCount, 0);

    // 3. Owner publishes finalizedResult -> invalidates snapshot cache -> student immediately sees 80%!
    const pub = await http.post(`/api/results/${finalizedResult._id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pub.status, 200);

    const stuAfterPub = await http.get('/api/student-analytics/me', { as: w.studentA1 });
    assert.equal(stuAfterPub.status, 200);
    assert.equal(stuAfterPub.body.data.cacheHit, false);
    assert.equal(stuAfterPub.body.data.overview.officialOverview.averagePercentage, 80);

    // 4. Owner corrects marks 80 -> 92 -> invalidates cache -> parent immediately sees 92%!
    const corr = await http.post(`/api/results/${finalizedResult._id}/correct`, {
      as: w.ownerA,
      body: { obtainedMarks: 92, reason: 'Re-check approved (+12)' },
    });
    assert.equal(corr.status, 200);

    const parAfterCorr = await http.get(`/api/student-analytics/children/${childDoc._id}`, { as: w.parentA1 });
    assert.equal(parAfterCorr.status, 200);
    assert.equal(parAfterCorr.body.data.overview.officialOverview.averagePercentage, 92);
  });

  it('blocks cross-tenant access, guardian unlinking, parameter spoofing, invalid dates & XSS search', async () => {
    // Institute B owner sees empty student directory & 404 on Institute A student
    const bList = await http.get('/api/student-analytics/students', { as: w.ownerB });
    assert.equal(bList.status, 200);
    assert.equal(bList.body.data.items.length, 0);
    assert.equal((await http.get(`/api/student-analytics/students/${childDoc._id}`, { as: w.ownerB })).status, 404);

    // SuperAdmin holds no institute student analytics permissions (403)
    assert.equal((await http.get('/api/student-analytics/students', { as: w.superAdmin })).status, 403);

    // Student /me rejects unknown query params like ?studentId=... (strict Zod)
    const spoofRes = await http.get(`/api/student-analytics/me?studentId=${peerDoc._id}`, { as: w.studentA1 });
    assert.equal(spoofRes.status, 400);

    // Invalid date range rejected cleanly
    const badDates = await http.get(
      '/api/student-analytics/me?startDate=2026-11-20T00:00:00Z&endDate=2026-10-01T00:00:00Z',
      { as: w.studentA1 }
    );
    assert.equal(badDates.status, 400);

    // XSS blocked on staff student search
    const xssSearch = await http.get(
      `/api/student-analytics/students?search=${encodeURIComponent('<script>alert(1)</script>')}`,
      { as: w.ownerA }
    );
    assert.equal(xssSearch.status, 400);

    // Guardian unlink immediately revokes parent child analytics (404)
    await http.post(`/api/students/${childDoc._id}/guardians/${guardianLink._id}/unlink`, {
      as: w.ownerA,
      body: {},
    });
    assert.equal((await http.get(`/api/student-analytics/children/${childDoc._id}`, { as: w.parentA1 })).status, 404);
  });
});
