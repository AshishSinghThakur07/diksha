// tests/security/studyMaterial.pwa.security.test.js
// Module 23 Sprint 09/10 — PWA Cache Security, Account Isolation, Tenant Boundaries & Reconnect Revocation Tests.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { src } = require('../helpers/server');

const Batch = src('models/Batch');
const Student = src('models/Student');
const StudyMaterial = src('models/StudyMaterial');
const Subject = src('models/Subject');
const User = src('models/User');

let http;
let w;
let batchA1;
let subj;

describe('Module 23 — PWA Learning Security, Account Isolation & Revocation', () => {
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
    subj = await Subject.create({ instituteId: w.A._id, name: 'Mathematics', subjectCode: 'MAT-1' });
    const stu = await Student.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      admissionNumber: 'ADM-2399',
      firstName: 'Nikhil',
      email: 'nikhil@test.local',
    });
    await User.updateOne({ _id: w.studentA1._id }, { $set: { linkedStudentId: stu._id } });
    batchA1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Math Batch',
      batchCode: 'MB1',
      students: [{ studentId: stu._id }],
    });
  });

  it('isolates bookmarks & access logs per user and revokes offline-revalidate eligibility on batch removal', async () => {
    const matRes = await http.post('/api/study-materials', {
      as: w.ownerA,
      body: {
        title: 'Calculus Integrals PDF Link',
        subjectId: String(subj._id),
        audienceType: 'batches',
        batchIds: [String(batchA1._id)],
        materialType: 'external_link',
        externalUrl: 'https://example.com/integrals',
        status: 'published',
      },
    });
    assert.equal(matRes.status, 201);
    const matId = matRes.body.data.material._id;

    // Student bookmarks & logs access
    await http.post(`/api/study-materials/${matId}/bookmark`, { as: w.studentA1, body: {} });
    await http.post(`/api/study-materials/${matId}/access`, { as: w.studentA1, body: {} });

    // Same-institute staff (ownerA) must NOT see student's personal bookmarks or access logs
    const ownerBookmarks = await http.get('/api/study-materials/bookmarks', { as: w.ownerA });
    assert.equal(ownerBookmarks.status, 200);
    assert.equal(ownerBookmarks.body.data.bookmarks.length, 0);

    const ownerRecent = await http.get('/api/study-materials/recent', { as: w.ownerA });
    assert.equal(ownerRecent.status, 200);
    assert.equal(ownerRecent.body.data.recent.length, 0);

    // Cross-tenant & unauthenticated probes fail safely
    assert.equal((await http.get('/api/study-materials/learning-dashboard', { as: null })).status, 401);
    assert.equal((await http.post(`/api/study-materials/${matId}/access`, { as: w.ownerB, body: {} })).status, 404);

    // Unenroll student -> reconnect revalidation immediately marks material revoked_or_deleted
    await Batch.updateOne({ _id: batchA1._id }, { $set: { students: [] } }).byTenant(w.A._id);
    const reval = await http.post('/api/study-materials/offline-revalidate', {
      as: w.studentA1,
      body: { items: [{ materialId: matId }] },
    });
    assert.equal(reval.status, 200);
    assert.equal(reval.body.data.results[0].status, 'revoked_or_deleted');
  });

  it('verifies single manifest, service worker non-caching of tokens/APIs, and session cleanup implementation', () => {
    const clientRoot = path.resolve(__dirname, '../../client');
    const swExt = fs.readFileSync(path.join(clientRoot, 'public/diksha-sw-ext.js'), 'utf8');
    const offlineJs = fs.readFileSync(path.join(clientRoot, 'src/utils/offlineStorage.js'), 'utf8');
    const cleanupJs = fs.readFileSync(path.join(clientRoot, 'src/utils/sessionCleanup.js'), 'utf8');
    const viteConfig = fs.readFileSync(path.join(clientRoot, 'vite.config.js'), 'utf8');
    const manifest = JSON.parse(fs.readFileSync(path.join(clientRoot, 'public/manifest.json'), 'utf8'));

    assert.match(viteConfig, /url\.pathname\.startsWith\('\/api\/'\)[\s\S]*?handler: 'NetworkOnly'/);
    assert.match(swExt, /caches\.delete\('api-cache'\)/);
    assert.doesNotMatch(swExt, /addEventListener\('fetch'/);
    assert.ok(swExt.includes('CLEAR_USER_CACHES'));
    assert.ok(!offlineJs.includes('localStorage'));
    assert.ok(!offlineJs.includes('JWT') && !offlineJs.includes('Authorization'));
    assert.ok(cleanupJs.includes('clearAllOfflineStorage'));
    assert.ok(cleanupJs.includes('queryClient.clear'));
    assert.equal(manifest.short_name, 'DIKSHA');
    assert.equal(manifest.display, 'standalone');
    assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2);
  });
});
