/* global FormData, Blob */
// tests/api/studyMaterial.learning.test.js
// Module 23 Sprint 02 — Learning Dashboard, Subject Summary, Bookmarks, Recent Access, Offline Eligibility & Revalidation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const File = src('models/File');
const StorageQuota = src('models/StorageQuota');
const Student = src('models/Student');
const StudyMaterial = src('models/StudyMaterial');
const StudyMaterialAccessLog = src('models/StudyMaterialAccessLog');
const StudyMaterialBookmark = src('models/StudyMaterialBookmark');
const Subject = src('models/Subject');
const User = src('models/User');
const { generateToken } = src('utils/jwt');

const SAMPLE_PDF = Buffer.from('%PDF-1.4\n%Learning Test\n');

const uploadStudyFile = async (baseUrl, user) => {
  const form = new FormData();
  form.append('file', new Blob([SAMPLE_PDF], { type: 'application/pdf' }), 'notes.pdf');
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
let subjectPhy;
let batchA1;
let batchA2;

describe('Module 23 — Learning Dashboard, Bookmarks, Recent Access & Offline Eligibility APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      Batch, File, StorageQuota, Student, StudyMaterial, StudyMaterialAccessLog, StudyMaterialBookmark, Subject, User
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

    subjectPhy = await Subject.create({ instituteId: w.A._id, name: 'Physics', subjectCode: 'PHY-23' });

    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2301',
      firstName: 'Kavya',
      email: 'kavya@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });

    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Batch A1',
      batchCode: 'BA1',
      students: [{ studentId: stu._id }],
    });
    batchA2 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Batch A2',
      batchCode: 'BA2',
      students: [],
    });
  });

  it('tracks bookmarks, recent access, learning dashboard, and offline revalidation strictly per user & authorization', async () => {
    const up = await uploadStudyFile(http.baseUrl, w.ownerA);
    assert.equal(up.status, 201);

    // 1. Authorized published file material in batchA1
    const m1 = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Ray Optics Complete Notes',
        subjectId: String(subjectPhy._id),
        chapterNumber: 4,
        chapterTitle: 'Ray Optics',
        category: 'Class Notes',
        materialType: 'file',
        fileId: up.body.data.file._id,
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        status: 'published',
      },
    });
    assert.equal(m1.status, 201);
    const matId = m1.body.data.material._id;

    // 2. Unauthorized batchA2 material
    const m2 = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Batch A2 Restricted Notes',
        subjectId: String(subjectPhy._id),
        materialType: 'external_link',
        externalUrl: 'https://example.com/a2-only',
        audienceType: 'batches',
        batchIds: [String(batchA2._id)],
        status: 'published',
      },
    });
    assert.equal(m2.status, 201);
    const forbiddenMatId = m2.body.data.material._id;

    // Bookmark authorized material (idempotent twice) + reject unauthorized material & cross-tenant probe
    const b1 = await http.post(`/api/study-materials/${matId}/bookmark`, { as: w.studentA1, body: {} });
    assert.equal(b1.status, 200);
    assert.equal(b1.body.data.bookmarked, true);
    const bDup = await http.post(`/api/study-materials/${matId}/bookmark`, { as: w.studentA1, body: {} });
    assert.equal(bDup.status, 200);
    assert.equal(await StudyMaterialBookmark.countDocuments({ userId: w.studentA1._id }).byTenant(w.A._id), 1);

    assert.equal((await http.post(`/api/study-materials/${forbiddenMatId}/bookmark`, { as: w.studentA1, body: {} })).status, 403);
    assert.equal((await http.post(`/api/study-materials/${matId}/bookmark`, { as: w.ownerB, body: {} })).status, 404);

    // Record access twice -> single record with accessCount === 2
    const a1 = await http.post(`/api/study-materials/${matId}/access`, { as: w.studentA1, body: {} });
    const a2 = await http.post(`/api/study-materials/${matId}/access`, { as: w.studentA1, body: {} });
    assert.equal(a1.status, 200);
    assert.equal(a2.body.data.accessCount, 2);
    assert.equal((await http.post(`/api/study-materials/${forbiddenMatId}/access`, { as: w.studentA1, body: {} })).status, 403);

    // Learning dashboard returns only authorized items, subjects, continueLearning & stats
    const dash = await http.get('/api/study-materials/learning-dashboard', { as: w.studentA1 });
    assert.equal(dash.status, 200);
    assert.equal(dash.body.data.continueLearning._id, matId);
    assert.equal(dash.body.data.activitySummary.bookmarkCount, 1);
    assert.equal(dash.body.data.activitySummary.totalAccessEvents, 2);
    assert.equal(dash.body.data.subjects.length, 1);
    assert.equal(dash.body.data.subjects[0].materialCount, 1);

    // Offline eligible returns file-backed authorized material
    const off = await http.get('/api/study-materials/offline-eligible', { as: w.studentA1 });
    assert.equal(off.status, 200);
    assert.equal(off.body.data.materials.length, 1);
    assert.equal(off.body.data.materials[0].offlineEligible, true);

    // Revalidate while valid -> valid; after archiving -> revoked_or_deleted
    const rev1 = await http.post('/api/study-materials/offline-revalidate', {
      as: w.studentA1,
      body: { items: [{ materialId: matId, savedUpdatedAt: m1.body.data.material.updatedAt }] },
    });
    assert.equal(rev1.status, 200);
    assert.equal(rev1.body.data.results[0].status, 'valid');

    await http.post(`/api/study-materials/${matId}/archive`, { as: w.ownerA, body: {} });
    const rev2 = await http.post('/api/study-materials/offline-revalidate', {
      as: w.studentA1,
      body: { items: [{ materialId: matId }] },
    });
    assert.equal(rev2.status, 200);
    assert.equal(rev2.body.data.results[0].status, 'revoked_or_deleted');

    // Archived item automatically disappears from bookmarks & recent list
    const bmAfter = await http.get('/api/study-materials/bookmarks', { as: w.studentA1 });
    assert.equal(bmAfter.body.data.bookmarks.length, 0);
    const recAfter = await http.get('/api/study-materials/recent', { as: w.studentA1 });
    assert.equal(recAfter.body.data.recent.length, 0);

    // Delete bookmark cleans record
    const delBm = await http.delete(`/api/study-materials/${matId}/bookmark`, { as: w.studentA1 });
    assert.equal(delBm.status, 200);
    assert.equal(await StudyMaterialBookmark.countDocuments({ userId: w.studentA1._id }).byTenant(w.A._id), 0);
  });
});
