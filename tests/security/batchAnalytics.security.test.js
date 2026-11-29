// tests/security/batchAnalytics.security.test.js
// Module 35 Sprint 9 — RBAC, Cross-Tenant Isolation, Formula-Safe Export, Cache Invalidation & Input Hardening.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AttendanceSession = src('models/AttendanceSession');
const Batch = src('models/Batch');
const BatchAnalyticsSnapshot = src('models/BatchAnalyticsSnapshot');
const Result = src('models/Result');
const ResultAuditHistory = src('models/ResultAuditHistory');
const Student = src('models/Student');
const Tutor = src('models/Tutor');
const User = src('models/User');

let http;
let w;
let stu1;
let tutorDoc;
let batch1;
let unassignedBatch;
let branchA2Batch;
let finalizedResult;

describe('Module 35 Sprint 9 — Batch Analytics Security, Export & Cache Invalidation', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(
      AttendanceSession,
      Batch,
      BatchAnalyticsSnapshot,
      Result,
      ResultAuditHistory,
      Student,
      Tutor,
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

    stu1 = await f.createStudent(w.A._id, w.a1._id, {
      firstName: '=CMD()',
      lastName: 'FormulaSafe',
      admissionNumber: 'ADM-3591',
    });

    tutorDoc = await Tutor.create({
      instituteId: w.A._id,
      branchIds: [w.a1._id],
      linkedUserId: w.tutorA1._id,
      tutorCode: 'TUT-3591',
      firstName: 'Anita',
      lastName: 'Sharma',
      email: 'anita.3591@test.local',
      phone: '9999900091',
      status: 'active',
    });

    batch1 = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Physics Elite 359',
      batchCode: 'PHY-359',
      students: [{ studentId: stu1._id }],
      tutors: [{ tutorId: tutorDoc._id }],
      status: 'active',
    });

    unassignedBatch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      name: 'Unassigned A1 Batch',
      batchCode: 'UNA-359',
      students: [],
      tutors: [],
      status: 'active',
    });

    branchA2Batch = await Batch.create({
      instituteId: w.A._id,
      branchId: w.a2._id,
      name: 'Branch A2 Secret',
      batchCode: 'BA2-359',
      students: [],
      tutors: [],
      status: 'active',
    });

    finalizedResult = await Result.create({
      instituteId: w.A._id,
      branchId: w.a1._id,
      batchId: batch1._id,
      studentId: stu1._id,
      sourceType: 'assessment',
      sourceKey: 'sec-359-1',
      title: 'Term Test',
      obtainedMarks: 70,
      maximumMarks: 100,
      percentage: 70,
      passed: true,
      status: 'finalized',
      isProvisional: false,
      completionState: 'complete',
      createdBy: w.ownerA._id,
    });
  });

  it('enforces RBAC, branch/tutor scope, cross-tenant 404, and PII-free SuperAdmin summary', async () => {
    // Student & Parent denied on all batch analytics & platform routes
    for (const caller of [w.studentA1, w.parentA1]) {
      assert.equal((await http.get('/api/batch-analytics', { as: caller })).status, 403);
      assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: caller })).status, 403);
      assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/students`, { as: caller })).status, 403);
      assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/export`, { as: caller })).status, 403);
      assert.equal((await http.get('/api/batch-analytics/platform', { as: caller })).status, 403);
    }

    // Cross-tenant owner gets empty batch directory and 404 on Institute A batch/export
    const bList = await http.get('/api/batch-analytics', { as: w.ownerB });
    assert.equal(bList.status, 200);
    assert.equal(bList.body.data.items.length, 0);
    assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerB })).status, 404);
    assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/export`, { as: w.ownerB })).status, 404);

    // Branch admin blocked (404) on branch a2 batch
    assert.equal((await http.get(`/api/batch-analytics/${branchA2Batch._id}/dashboard`, { as: w.adminA1 })).status, 404);

    // Tutor allowed on assigned batch1 (200) and blocked (404) on unassignedBatch
    assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.tutorA1 })).status, 200);
    assert.equal((await http.get(`/api/batch-analytics/${unassignedBatch._id}/dashboard`, { as: w.tutorA1 })).status, 404);

    // SuperAdmin blocked (403) on institute batch routes, allowed (200) on anonymized /platform only
    assert.equal((await http.get('/api/batch-analytics', { as: w.superAdmin })).status, 403);
    assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.superAdmin })).status, 403);

    const plat = await http.get('/api/batch-analytics/platform', { as: w.superAdmin });
    assert.equal(plat.status, 200);
    assert.equal(plat.body.data.scope, 'platform_anonymized');
    assert.equal(plat.body.data.totalBatches, 3);
    assert.equal(JSON.stringify(plat.body.data).includes('Physics Elite'), false);
    assert.equal(JSON.stringify(plat.body.data).includes('ADM-3591'), false);
  });

  it('caches snapshots cleanly, invalidates on result corrections & attendance creation, and blocks CSV injection / invalid params', async () => {
    const first = await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerA });
    assert.equal(first.status, 200);
    assert.equal(first.body.data.cacheHit, false);
    assert.equal(first.body.data.academicSummary.averagePercentage, 70);

    const second = await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerA });
    assert.equal(second.status, 200);
    assert.equal(second.body.data.cacheHit, true);

    // Publish + Correct marks 70 -> 88 -> invalidates batch cache automatically
    const pub = await http.post(`/api/results/${finalizedResult._id}/publish`, { as: w.ownerA, body: {} });
    assert.equal(pub.status, 200);
    const corr = await http.post(`/api/results/${finalizedResult._id}/correct`, {
      as: w.ownerA,
      body: { obtainedMarks: 88, reason: 'Verified bonus score' },
    });
    assert.equal(corr.status, 200);

    const afterResultUpdate = await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerA });
    assert.equal(afterResultUpdate.status, 200);
    assert.equal(afterResultUpdate.body.data.cacheHit, false);
    assert.equal(afterResultUpdate.body.data.academicSummary.averagePercentage, 88);

    // Populate snapshot cache again, then create an attendance session -> must invalidate cache
    assert.equal((await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerA })).body.data.cacheHit, true);

    const attRes = await http.post('/api/attendance/sessions', {
      as: w.ownerA,
      body: {
        batchId: String(batch1._id),
        attendanceDate: '2026-09-15',
        records: [{ studentId: String(stu1._id), status: 'present' }],
      },
    });
    assert.equal(attRes.status, 201);

    const afterAtt = await http.get(`/api/batch-analytics/${batch1._id}/dashboard`, { as: w.ownerA });
    assert.equal(afterAtt.status, 200);
    assert.equal(afterAtt.body.data.cacheHit, false);
    assert.equal(afterAtt.body.data.attendanceSummary.batchAttendancePercentage, 100);

    // Formula-safe CSV export neutralizes leading '=' cell
    const csvRes = await http.get(`/api/batch-analytics/${batch1._id}/export?format=csv`, { as: w.ownerA });
    assert.equal(csvRes.status, 200);
    assert.ok(csvRes.headers.get('content-type').includes('text/csv'));
    assert.ok(csvRes.text.includes("'=CMD() FormulaSafe"));

    // JSON export returns structured data
    const jsonRes = await http.get(`/api/batch-analytics/${batch1._id}/export?format=json`, { as: w.ownerA });
    assert.equal(jsonRes.status, 200);
    const parsed = JSON.parse(jsonRes.text);
    assert.equal(parsed.academicSummary.averagePercentage, 88);

    // Invalid date range & XSS query rejected with 400
    const badDates = await http.get(
      `/api/batch-analytics/${batch1._id}/dashboard?dateFrom=2026-10-10&dateTo=2026-09-01`,
      { as: w.ownerA }
    );
    assert.equal(badDates.status, 400);

    const xssQuery = await http.get(
      `/api/batch-analytics?search=${encodeURIComponent('<script>alert(1)</script>')}`,
      { as: w.ownerA }
    );
    assert.equal(xssQuery.status, 400);
  });
});
