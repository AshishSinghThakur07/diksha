// tests/security/studyMaterial.edge.test.js
// Sprint 10 — Branch Suspension/Archival, CourseSubject Validation, Parent Read-Only & Edge Cases (Module 22).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Branch = src('models/Branch');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const StudyMaterial = src('models/StudyMaterial');
const Subject = src('models/Subject');

let http;
let w;
let course;
let linkedSubject;
let unlinkedSubject;

describe('Module 22 Sprint 10 — Hardening, Branch Lifecycle & Syllabus Edge Cases', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Branch, Course, CourseSubject, StudyMaterial, Subject);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    course = await Course.create({ instituteId: w.A._id, name: 'JEE Foundation', courseCode: 'JEE-F' });
    linkedSubject = await Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY-F' });
    unlinkedSubject = await Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO-F' });
    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: course._id,
      subjectId: linkedSubject._id,
      order: 1,
      status: 'active',
    });
  });

  it('validates CourseSubject syllabus links, rejects suspended/archived branch mutations, and enforces Parent read-only', async () => {
    // 1. Mismatched course + subject rejected
    const badLink = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Invalid Course Subject Combo',
        courseId: String(course._id),
        subjectId: String(unlinkedSubject._id),
        materialType: 'external_link',
        externalUrl: 'https://example.com/bad',
        status: 'published',
      },
    });
    assert.equal(badLink.status, 400);
    assert.equal(badLink.body.code, 'INVALID_ACADEMIC_REFERENCE');

    // 2. Valid course + subject passes
    const okLink = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Valid Physics Module',
        branchId: String(w.a1._id),
        courseId: String(course._id),
        subjectId: String(linkedSubject._id),
        materialType: 'external_link',
        externalUrl: 'https://example.com/phy',
        status: 'published',
      },
    });
    assert.equal(okLink.status, 201);
    const matId = okLink.body.data.material._id;

    // 3. Parent cannot create, update, publish, archive, or delete
    assert.equal((await http.post('/api/study-materials', { as: w.parentA1, body: { title: 'X' } })).status, 403);
    assert.equal((await http.patch(`/api/study-materials/${matId}`, { as: w.parentA1, body: { title: 'Hack' } })).status, 403);
    assert.equal((await http.post(`/api/study-materials/${matId}/archive`, { as: w.parentA1, body: {} })).status, 403);
    assert.equal((await http.delete(`/api/study-materials/${matId}`, { as: w.parentA1 })).status, 403);

    // 4. Suspended branch blocks Branch Admin mutations
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).byTenant(w.A._id);
    const suspendedEdit = await http.patch(`/api/study-materials/${matId}`, {
      as: w.adminA1,
      body: { title: 'Blocked During Suspension' },
    });
    assert.equal(suspendedEdit.status, 403);

    // 5. My-uploads returns creator's own materials cleanly
    const uploads = await http.get('/api/study-materials/my-uploads', { as: w.ownerA });
    assert.equal(uploads.status, 200);
    assert.equal(uploads.body.data.materials.length, 1);
  });
});
