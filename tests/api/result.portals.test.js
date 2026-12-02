// tests/api/result.portals.test.js
// Module 33 Sprint 08 — Student & Parent Published Result Portals & ParentPortal Assessments Activation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Assessment = src('models/Assessment');
const Result = src('models/Result');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const User = src('models/User');

let http;
let w;
let parentDoc;
let childDoc;
let peerDoc;
let draftRes;
let pubRes;

describe('Module 33 Sprint 08 — Student & Parent Published Result Portals', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Parent, Result, Student, StudentGuardian, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const [p, c1, peer] = await Promise.all([
      f.createParent(w.A._id, { firstName: 'Sita', lastName: 'Rao', phone: '9876503380' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Rohan', lastName: 'Rao', admissionNumber: 'ADM-3381' }),
      f.createStudent(w.A._id, w.a1._id, { firstName: 'Peer', lastName: 'Student', admissionNumber: 'ADM-3382' }),
    ]);
    parentDoc = p;
    childDoc = c1;
    peerDoc = peer;

    await Promise.all([
      User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: childDoc._id } }),
      http.post(`/api/parents/${parentDoc._id}/account-link`, {
        as: w.ownerA,
        body: { userId: String(w.parentA1._id) },
      }),
      f.createGuardianLink(w.A._id, childDoc._id, parentDoc._id, { relationshipType: 'MOTHER', isPrimary: true }),
    ]);

    const aId = (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Result fixture 1', createdBy: w.ownerA._id }))._id;
    draftRes = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: aId,
      studentId: childDoc._id,
      sourceType: 'assessment',
      sourceKey: `a:${aId}:draft`,
      title: 'Unpublished Draft Score',
      obtainedMarks: 40,
      maximumMarks: 50,
      percentage: 80,
      passed: true,
      status: 'finalized',
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });

    const aId2 = (await Assessment.create({ instituteId: w.A._id, branchId: w.a1._id, title: 'Result fixture 2', createdBy: w.ownerA._id }))._id;
    pubRes = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      assessmentId: aId2,
      studentId: childDoc._id,
      sourceType: 'consolidated_term',
      sourceKey: `term:${aId2}:pub`,
      title: 'Term 1 Official Marksheet',
      obtainedMarks: 88,
      maximumMarks: 100,
      percentage: 88,
      passed: true,
      grade: 'A',
      teacherFeedback: 'Consistent performance across modules.',
      status: 'published',
      publishedAt: new Date(),
      createdBy: w.ownerA._id,
      updatedBy: w.ownerA._id,
    });
  });

  it('serves only published/corrected results to Student (/my) and verified Parent (/children/:studentId) and marks assessments active', async () => {
    const portalMe = await http.get('/api/parents/me', { as: w.parentA1 });
    assert.equal(portalMe.status, 200);
    assert.deepEqual(portalMe.body.data.modulesStatus.assessments, { available: true, status: 'active' });

    const stuList = await http.get('/api/results/my', { as: w.studentA1 });
    assert.equal(stuList.status, 200);
    assert.equal(stuList.body.data.items.length, 1);
    assert.equal(stuList.body.data.items[0]._id, String(pubRes._id));
    assert.equal(stuList.body.data.items.some((i) => i._id === String(draftRes._id)), false);

    const parChild = await http.get(`/api/results/children/${childDoc._id}`, { as: w.parentA1 });
    assert.equal(parChild.status, 200);
    assert.equal(parChild.body.data.items.length, 1);
    assert.equal(parChild.body.data.items[0].teacherFeedback, 'Consistent performance across modules.');

    // Parent cannot probe peer student's results (404)
    const parPeer = await http.get(`/api/results/children/${peerDoc._id}`, { as: w.parentA1 });
    assert.equal(parPeer.status, 404);

    // Student cannot invoke /children/:id for another student (403)
    const stuForbidden = await http.get(`/api/results/children/${peerDoc._id}`, { as: w.studentA1 });
    assert.equal(stuForbidden.status, 403);
  });
});
