// tests/api/studyMaterial.crud.test.js
// Sprint 03 — Study Material CRUD, validation, deduplication, optimistic concurrency & soft deletion.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const StudyMaterial = src('models/StudyMaterial');
const Course = src('models/Course');
const CourseSubject = src('models/CourseSubject');
const Subject = src('models/Subject');
const AcademicSession = src('models/AcademicSession');

let http;
let w;

describe('Module 22 Sprint 03 — Study Material CRUD API', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(StudyMaterial, Course, CourseSubject, Subject, AcademicSession);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
  });

  it('creates, fetches, updates with optimistic lock, deduplicates via clientRequestId, and soft-deletes materials', async () => {
    const [course, subject, session] = await Promise.all([
      Course.create({ instituteId: w.A._id, name: 'JEE Main', courseCode: 'JEEM', createdBy: w.ownerA._id }),
      Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY', createdBy: w.ownerA._id }),
      AcademicSession.create({
        instituteId: w.A._id,
        name: '2026-27',
        sessionCode: '2026-27',
        startDate: new Date('2026-04-01T00:00:00.000Z'),
        endDate: new Date('2027-03-31T00:00:00.000Z'),
        status: 'active',
        isCurrent: true,
        createdBy: w.ownerA._id,
      }),
    ]);

    await CourseSubject.create({
      instituteId: w.A._id,
      courseId: course._id,
      subjectId: subject._id,
      order: 1,
      createdBy: w.ownerA._id,
    });

    const meta = await http.get('/api/study-materials/meta', { as: w.ownerA });
    assert.equal(meta.status, 200);
    assert.ok(meta.body.data.categories.includes('Class Notes'));
    assert.equal(meta.body.data.subjects.length, 1);

    // Create external learning resource material
    const createRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Kinematics Lecture Notes',
        description: 'Motion in 1D & 2D graphs',
        academicSessionId: String(session._id),
        courseId: String(course._id),
        subjectId: String(subject._id),
        chapterNumber: 1,
        chapterTitle: 'Motion in a Straight Line',
        topic: 'Velocity-Time Graphs',
        category: 'Class Notes',
        materialType: 'external_link',
        externalUrl: 'https://ncert.nic.in/kinematics.pdf',
        audienceType: 'institute',
        tags: ['physics', 'kinematics'],
        language: 'en',
        difficultyLevel: 'intermediate',
        status: 'published',
        clientRequestId: 'mat-crud-1',
      },
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const mat = createRes.body.data.material;
    assert.equal(mat.status, 'published');
    assert.equal(mat.subject.name, 'Physics');
    assert.equal(mat.course.courseCode, 'JEEM');

    // Duplicate retry with same clientRequestId deduplicates cleanly
    const dupRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Kinematics Lecture Notes',
        materialType: 'external_link',
        externalUrl: 'https://ncert.nic.in/kinematics.pdf',
        clientRequestId: 'mat-crud-1',
      },
    });
    assert.equal(dupRes.status, 200);
    assert.equal(dupRes.body.data.deduplicated, true);
    assert.equal(String(dupRes.body.data.material._id), String(mat._id));

    // Read by ID & list
    const detail = await http.get(`/api/study-materials/${mat._id}`, { as: w.ownerA });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.material.title, 'Kinematics Lecture Notes');

    // Update cleanly
    const updated = await http.patch(`/api/study-materials/${mat._id}`, {
      as: w.ownerA,
      body: {
        title: 'Kinematics Comprehensive Notes',
        expectedUpdatedAt: mat.updatedAt,
      },
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.material.title, 'Kinematics Comprehensive Notes');
    assert.equal(updated.body.data.material.subject.name, 'Physics');

    // Stale expectedUpdatedAt rejected with 409 CONCURRENT_MODIFICATION
    const conflict = await http.patch(`/api/study-materials/${mat._id}`, {
      as: w.ownerA,
      body: {
        title: 'Stale Overwrite',
        expectedUpdatedAt: mat.updatedAt,
      },
    });
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'CONCURRENT_MODIFICATION');

    // Soft delete removes from active retrieval
    const delRes = await http.delete(`/api/study-materials/${mat._id}`, { as: w.ownerA });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.data.status, 'deleted');

    const afterDel = await http.get(`/api/study-materials/${mat._id}`, { as: w.ownerA });
    assert.equal(afterDel.status, 404);
  });

  it('rejects strict unknown body fields, cross-tenant academic references, and unauthorized student creates', async () => {
    const foreignSubject = await Subject.create({
      instituteId: w.B._id,
      name: 'Chemistry B',
      subjectCode: 'CHEMB',
      createdBy: w.ownerB._id,
    });

    const badUnknown = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Hack Body',
        materialType: 'external_link',
        externalUrl: 'https://example.com',
        instituteId: String(w.B._id),
      },
    });
    assert.equal(badUnknown.status, 400);

    const crossTenantSubj = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Foreign Subject',
        subjectId: String(foreignSubject._id),
        materialType: 'external_link',
        externalUrl: 'https://example.com',
      },
    });
    assert.equal(crossTenantSubj.status, 400);
    assert.equal(crossTenantSubj.body.code, 'INVALID_ACADEMIC_REFERENCE');

    const studentForbidden = await http.post('/api/study-materials', {
      as: w.studentA1,
      body: {
        title: 'Student Upload',
        materialType: 'external_link',
        externalUrl: 'https://example.com',
      },
    });
    assert.equal(studentForbidden.status, 403);
  });
});
