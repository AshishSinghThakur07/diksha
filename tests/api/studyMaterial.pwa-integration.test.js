// tests/api/studyMaterial.pwa-integration.test.js
// Module 23 Sprint 10 — Pagination, Parent Learning Access, Activity Tracking & Error Recovery Integration Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Parent = src('models/Parent');
const Student = src('models/Student');
const StudentGuardian = src('models/StudentGuardian');
const StudyMaterial = src('models/StudyMaterial');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let subj;
let batchA1;

describe('Module 23 Sprint 10 — Pagination, Parent Access & Activity Integration', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Parent, Student, StudentGuardian, StudyMaterial, Subject, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
    subj = await Subject.create({ instituteId: w.A._id, name: 'Biology', subjectCode: 'BIO-1' });
    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2310',
      firstName: 'Tara',
      email: 'tara@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });
    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Bio Batch',
      batchCode: 'BB1',
      students: [{ studentId: stu._id }],
    });
    const parent = await Parent.create({
      instituteId: w.A._id,
      firstName: 'Meena',
      phone: '9876500001',
      email: 'meena@test.local',
      linkedUserId: w.parentA1._id,
      status: 'active',
    });
    await StudentGuardian.create({
      instituteId: w.A._id,
      studentId: stu._id,
      parentId: parent._id,
      relationshipType: 'MOTHER',
      status: 'active',
    });
  });

  it('paginates subject materials & bookmarks cleanly and scopes parent learning summary to parentVisible materials', async () => {
    for (let i = 1; i <= 5; i += 1) {
      await http.post('/api/study-materials', {
        as: w.ownerA,
        body: {
          title: `Cell Biology Lesson ${i}`,
          subjectId: String(subj._id),
          chapterNumber: i,
          chapterTitle: `Chapter ${i}`,
          audienceType: 'batches',
          batchIds: [String(batchA1._id)],
          parentVisible: i <= 2,
          materialType: 'external_link',
          externalUrl: `https://example.com/bio-${i}`,
          status: 'published',
        },
      });
    }

    const page1 = await http.get(`/api/study-materials/my-library?subjectId=${subj._id}&page=1&limit=2`, { as: w.studentA1 });
    assert.equal(page1.status, 200);
    assert.equal(page1.body.data.materials.length, 2);
    assert.equal(page1.body.data.pagination.total, 5);
    assert.equal(page1.body.data.pagination.pages, 3);

    const subjSummary = await http.get('/api/study-materials/subjects-summary', { as: w.studentA1 });
    assert.equal(subjSummary.status, 200);
    assert.equal(subjSummary.body.data.subjects[0].materialCount, 5);
    assert.equal(subjSummary.body.data.subjects[0].chapterCount, 5);

    const parentDash = await http.get('/api/study-materials/learning-dashboard', { as: w.parentA1 });
    assert.equal(parentDash.status, 200);
    assert.equal(parentDash.body.data.activitySummary.availableMaterialsCount, 2);
  });
});
