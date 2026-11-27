// tests/api/studyMaterial.hooks.test.js
// Sprint 07 — Domain Event Hooks, Subject/Batch Filtering, Pagination & Error Handling Tests (Module 22).

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Student = src('models/Student');
const StudyMaterial = src('models/StudyMaterial');
const Subject = src('models/Subject');
const User = src('models/User');
const { registerStudyMaterialHook } = src('services/studyMaterialHooks.service');
const { reconcileStudyMaterials } = src('jobs/studyMaterialScheduler');

let http;
let w;
let subjectPhy;
let subjectChem;
let batchA1;

describe('Module 22 Sprint 07 — Event Hooks, Browse Filters & Error Handling', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(Batch, Student, StudyMaterial, Subject, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    subjectPhy = await Subject.create({
      instituteId: w.A._id,
      name: 'Physics',
      subjectCode: 'PHY-101',
      status: 'active',
    });
    subjectChem = await Subject.create({
      instituteId: w.A._id,
      name: 'Chemistry',
      subjectCode: 'CHM-101',
      status: 'active',
    });

    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-701',
      firstName: 'Aarav',
      email: 'aarav@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Alpha JEE Batch',
      batchCode: 'ALP-01',
      status: 'active',
      students: [{ studentId: stu._id }],
    });
  });

  it('emits non-blocking published & scheduled hooks and isolates hook handler errors', async () => {
    const publishedEvents = [];
    const scheduledEvents = [];
    const unsubPub = registerStudyMaterialHook('published', (payload) => {
      publishedEvents.push(payload);
    });
    const unsubSched = registerStudyMaterialHook('scheduled', (payload) => {
      scheduledEvents.push(payload);
    });
    const unsubFailing = registerStudyMaterialHook('published', () => {
      throw new Error('Downstream hook failure must not break publication');
    });

    try {
      // 1. Immediate publish on create
      const immediate = await http.post('/api/study-materials', {
        as: w.ownerA,
        body: {
          title: 'Kinematics Formula Sheet',
          subjectId: String(subjectPhy._id),
          materialType: 'external_link',
          externalUrl: 'https://example.com/kinematics',
          audienceType: 'batches',
          batchIds: [String(batchA1._id)],
          status: 'published',
        },
      });
      assert.equal(immediate.status, 201);
      assert.equal(publishedEvents.length, 1);
      assert.equal(publishedEvents[0].title, 'Kinematics Formula Sheet');
      assert.deepEqual(publishedEvents[0].batchIds, [String(batchA1._id)]);

      // 2. Scheduled creation -> scheduled hook -> scheduler promotion -> published hook
      const future = new Date(Date.now() + 30 * 60 * 1000);
      const sched = await http.post('/api/study-materials', {
        as: w.ownerA,
        body: {
          title: 'Electrostatics Practice Set',
          subjectId: String(subjectPhy._id),
          materialType: 'video_link',
          externalUrl: 'https://example.com/electrostatics',
          audienceType: 'institute',
          status: 'scheduled',
          scheduledAt: future.toISOString(),
        },
      });
      assert.equal(sched.status, 201);
      assert.equal(scheduledEvents.length, 1);
      assert.equal(scheduledEvents[0].title, 'Electrostatics Practice Set');

      const stats = await reconcileStudyMaterials({ instituteId: w.A._id, now: new Date(future.getTime() + 1000) });
      assert.equal(stats.publishedCount, 1);
      assert.equal(publishedEvents.length, 2);
      assert.equal(publishedEvents[1].title, 'Electrostatics Practice Set');
    } finally {
      unsubPub();
      unsubSched();
      unsubFailing();
    }
  });

  it('supports subject/batch browsing, search, sorting, pagination, and returns safe 400/404 errors', async () => {
    await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Chapter 1 Motion Notes',
        subjectId: String(subjectPhy._id),
        chapterNumber: 1,
        chapterTitle: 'Motion in a Straight Line',
        topic: 'Velocity',
        category: 'Class Notes',
        materialType: 'external_link',
        externalUrl: 'https://example.com/ch1',
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        status: 'published',
      },
    });
    await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Chapter 2 Organic Reactions',
        subjectId: String(subjectChem._id),
        chapterNumber: 2,
        chapterTitle: 'Hydrocarbons',
        category: 'Practice Questions',
        materialType: 'external_link',
        externalUrl: 'https://example.com/ch2',
        audienceType: 'institute',
        status: 'published',
      },
    });

    const bySubj = await http.get(`/api/study-materials/subjects/${subjectPhy._id}`, { as: w.studentA1 });
    assert.equal(bySubj.status, 200);
    assert.equal(bySubj.body.data.materials.length, 1);
    assert.equal(bySubj.body.data.materials[0].subject.name, 'Physics');

    const byBatch = await http.get(`/api/study-materials/batches/${batchA1._id}`, { as: w.studentA1 });
    assert.equal(byBatch.status, 200);
    assert.equal(byBatch.body.data.materials.length, 1);

    const search = await http.get('/api/study-materials/my-library?search=Hydrocarbons&page=1&limit=1', { as: w.studentA1 });
    assert.equal(search.status, 200);
    assert.equal(search.body.data.materials.length, 1);
    assert.equal(search.body.data.pagination.total, 1);

    const accessExternal = await http.get(`/api/study-materials/${search.body.data.materials[0]._id}/access`, { as: w.studentA1 });
    assert.equal(accessExternal.status, 200);
    assert.equal(accessExternal.body.data.externalUrl, 'https://example.com/ch2');

    // Invalid ID & missing record handling
    assert.equal((await http.get('/api/study-materials/not-an-objectid', { as: w.studentA1 })).status, 400);
    assert.equal((await http.get('/api/study-materials/0123456789abcdef01234567', { as: w.studentA1 })).status, 404);
  });
});
