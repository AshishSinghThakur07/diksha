// tests/api/studentAnalytics.api.test.js
// Module 34 Sprint 07 — Student & Parent REST API Tests (/api/student-analytics/me & /children/:studentId).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Parent = src('models/Parent');
const Result = src('models/Result');
const Student = src('models/Student');
const StudentAnalyticsSnapshot = src('models/StudentAnalyticsSnapshot');
const StudentGuardian = src('models/StudentGuardian');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let childDoc;
let peerDoc;

describe('Module 34 Sprint 07 — Student & Parent Performance Analytics APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Parent, Result, Student, StudentAnalyticsSnapshot, StudentGuardian, Subject, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [pDoc, c1, peer, subMath] = await Promise.all([
      f.createParent(w.A._id, { firstName: 'Geeta', lastName: 'Iyer', phone: '9876503407' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Adi', lastName: 'Iyer', admissionNumber: 'ADM-3407A' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Peer', lastName: 'Kumar', admissionNumber: 'ADM-3407B' }),
      Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MAT3407', createdBy: w.ownerA._id }),
    ]);

    childDoc = c1;
    peerDoc = peer;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: childDoc._id } }),
      http.post(`/api/parents/${pDoc._id}/account-link`, {
        as: w.ownerA,
        body: { userId: String(w.parentA1._id) },
      }),
      f.createGuardianLink(w.A._id, childDoc._id, pDoc._id, { relationshipType: 'MOTHER', isPrimary: true }),
    ]);

    await Result.create([
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: childDoc._id,
        subjectId: subMath._id,
        sourceType: 'assessment',
        sourceKey: 'sa1',
        title: 'Unit 1 Algebra',
        obtainedMarks: 40,
        maximumMarks: 50,
        percentage: 80,
        passed: true,
        grade: 'A',
        status: 'published',
        publishedAt: new Date('2026-10-10T10:00:00Z'),
        subjectBreakdowns: [
          {
            subjectId: subMath._id,
            subjectName: 'Mathematics',
            subjectCode: 'MAT3407',
            sourceType: 'assessment',
            sourceTitle: 'Unit 1 Algebra',
            obtainedMarks: 40,
            maximumMarks: 50,
            percentage: 80,
            passed: true,
          },
        ],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
      {
        instituteId: w.A._id,
        branchId: w.a1._id,
        studentId: childDoc._id,
        subjectId: subMath._id,
        sourceType: 'quiz',
        sourceKey: 'sa2',
        title: 'Unit 2 Geometry',
        obtainedMarks: 45,
        maximumMarks: 50,
        percentage: 90,
        passed: true,
        grade: 'A+',
        status: 'published',
        publishedAt: new Date('2026-11-10T10:00:00Z'),
        subjectBreakdowns: [
          {
            subjectId: subMath._id,
            subjectName: 'Mathematics',
            subjectCode: 'MAT3407',
            sourceType: 'quiz',
            sourceTitle: 'Unit 2 Geometry',
            obtainedMarks: 45,
            maximumMarks: 50,
            percentage: 90,
            passed: true,
          },
        ],
        createdBy: w.ownerA._id,
        updatedBy: w.ownerA._id,
      },
    ]);
  });

  it('serves student /me and parent /children/:studentId analytics with no-store and blocks unauthorized access', async () => {
    const stuRes = await http.get('/api/student-analytics/me', { as: w.studentA1 });
    assert.equal(stuRes.status, 200);
    assert.match(String(stuRes.headers.get('cache-control') || ''), /no-store/i);
    assert.equal(stuRes.body.data.overview.officialOverview.averagePercentage, 85);
    assert.equal(stuRes.body.data.trends.progress.improvementDelta, 10);
    assert.equal(stuRes.body.data.cacheHit, false);

    // Repeat call hits snapshot cache cleanly
    const stuCached = await http.get('/api/student-analytics/me', { as: w.studentA1 });
    assert.equal(stuCached.status, 200);
    assert.equal(stuCached.body.data.cacheHit, true);

    const parRes = await http.get(`/api/student-analytics/children/${childDoc._id}`, { as: w.parentA1 });
    assert.equal(parRes.status, 200);
    assert.equal(parRes.body.data.subjects[0].subjectName, 'Mathematics');

    // Parent cannot probe unlinked peer child (404); student cannot hit staff endpoint (403)
    assert.equal((await http.get(`/api/student-analytics/children/${peerDoc._id}`, { as: w.parentA1 })).status, 404);
    assert.equal((await http.get(`/api/student-analytics/students/${childDoc._id}`, { as: w.studentA1 })).status, 403);
  });
});
