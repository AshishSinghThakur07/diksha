/* global FormData, Blob */
// tests/api/studyMaterial.lifecycle.test.js
// Sprint 06 — Draft, Publish, Unpublish, Idempotent Scheduling, Archive, Restore & Category Configuration Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const StudyMaterial = src('models/StudyMaterial');
const User = src('models/User');
const { generateToken } = src('utils/jwt');
const { reconcileStudyMaterials } = src('jobs/studyMaterialScheduler');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n%Lifecycle Test\n');

const uploadFile = async (baseUrl, user) => {
  const form = new FormData();
  form.append('file', new Blob([SAMPLE_PDF], { type: 'application/pdf' }), 'lifecycle.pdf');
  form.append('category', 'study_material');
  const res = await fetch(`${baseUrl}/api/files/upload`, {
    method: 'POST',
    headers: { Cookie: `token=${generateToken(String(user._id))}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

let http;
let w;

describe('Module 22 Sprint 06 — Publication Lifecycle, Idempotent Scheduling & Categories', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(File, StorageQuota, Student, StudyMaterial, User);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });

    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-601',
      firstName: 'Meera',
      email: 'meera@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });
  });

  it('executes publish -> unpublish -> archive -> restore and blocks restore if attached file was purged', async () => {
    const up = await uploadFile(http.baseUrl, w.ownerA);
    assert.equal(up.status, 201);
    const fileId = up.body.data.file._id;

    const createRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Thermodynamics Revision',
        materialType: 'file',
        fileId,
        audienceType: 'institute',
        status: 'draft',
      },
    });
    assert.equal(createRes.status, 201);
    const matId = createRes.body.data.material._id;

    // 1. Draft hidden from student
    assert.equal((await http.get('/api/study-materials/my-library', { as: w.studentA1 })).body.data.materials.length, 0);

    // 2. Publish -> visible to student
    const pub = await http.post(`/api/study-materials/${matId}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pub.status, 200);
    assert.equal(pub.body.data.material.status, 'published');
    assert.ok(pub.body.data.material.publishedAt);
    assert.equal((await http.get('/api/study-materials/my-library', { as: w.studentA1 })).body.data.materials.length, 1);

    // 3. Unpublish -> back to draft, hidden from student
    const unpub = await http.post(`/api/study-materials/${matId}/unpublish`, { as: w.ownerA, body: {} });
    assert.equal(unpub.status, 200);
    assert.equal(unpub.body.data.material.status, 'draft');
    assert.equal((await http.get('/api/study-materials/my-library', { as: w.studentA1 })).body.data.materials.length, 0);

    // 4. Archive -> cannot publish directly; must restore first
    const arch = await http.post(`/api/study-materials/${matId}/archive`, { as: w.ownerA, body: {} });
    assert.equal(arch.status, 200);
    assert.equal(arch.body.data.material.status, 'archived');

    const pubArch = await http.post(`/api/study-materials/${matId}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pubArch.status, 400);
    assert.equal(pubArch.body.code, 'INVALID_STATUS_TRANSITION');

    // Restore -> draft
    const rest = await http.post(`/api/study-materials/${matId}/restore`, { as: w.ownerA, body: {} });
    assert.equal(rest.status, 200);
    assert.equal(rest.body.data.material.status, 'draft');

    // Soft-delete material -> underlying file can now be deleted; afterwards restoring material is blocked!
    await http.delete(`/api/study-materials/${matId}`, { as: w.ownerA });
    await http.delete(`/api/files/${fileId}`, { as: w.ownerA });

    const restoreMissingFile = await http.post(`/api/study-materials/${matId}/restore`, { as: w.ownerA, body: {} });
    assert.equal(restoreMissingFile.status, 400);
    assert.equal(restoreMissingFile.body.code, 'FILE_UNAVAILABLE_FOR_RESTORE');
  });

  it('promotes scheduled materials idempotently at due time and lets institute admins customize categories', async () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const schedRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Scheduled Mock Test Paper',
        materialType: 'external_link',
        externalUrl: 'https://example.com/mock-paper',
        audienceType: 'institute',
        status: 'scheduled',
        scheduledAt: future.toISOString(),
      },
    });
    assert.equal(schedRes.status, 201);
    const schedId = schedRes.body.data.material._id;

    // Hidden before scheduledAt
    assert.equal((await http.get('/api/study-materials/my-library', { as: w.studentA1 })).body.data.materials.length, 0);

    // Concurrent scheduler ticks at future time -> atomic claim counts exact 1 publish, second sees 0
    const afterDue = new Date(future.getTime() + 1000);
    const [r1, r2] = await Promise.all([
      reconcileStudyMaterials({ instituteId: w.A._id, now: afterDue }),
      reconcileStudyMaterials({ instituteId: w.A._id, now: afterDue }),
    ]);
    assert.equal(r1.publishedCount + r2.publishedCount, 1);

    const visibleNow = await http.get('/api/study-materials/my-library', { as: w.studentA1 });
    assert.equal(visibleNow.body.data.materials.length, 1);
    assert.equal(String(visibleNow.body.data.materials[0]._id), String(schedId));

    // Category config: owner allowed, branch admin / tutor rejected
    assert.equal(
      (await http.patch('/api/study-materials/categories', { as: w.adminA1, body: { categories: ['Notes'] } })).status,
      403
    );
    const catRes = await http.patch('/api/study-materials/categories', {
      as: w.ownerA,
      body: { categories: ['Formula Sheets', 'Formula Sheets', 'DPPs'] },
    });
    assert.equal(catRes.status, 200);
    assert.deepEqual(catRes.body.data.categories, ['Formula Sheets', 'DPPs']);
  });
});
