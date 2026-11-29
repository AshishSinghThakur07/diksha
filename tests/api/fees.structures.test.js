// tests/api/fees.structures.test.js
// Module 36 Sprint 3 — Fee Structure CRUD, Versioning, Lifecycle, Branch Isolation & RBAC.

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const f = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSession = src('models/AcademicSession');
const FeeStructure = src('models/FeeStructure');

let http;
let w;
let sessionA;
let sessionB;

describe('Module 36 Sprint 3 — Fee Structure Management APIs', () => {
  before(async () => {
    await db.connect();
    await db.syncIndexes(AcademicSession, FeeStructure);
    http = await api.start();
  });

  after(async () => {
    await http.stop();
    await db.disconnect();
  });

  beforeEach(async () => {
    await db.clear();
    w = await build({ subscriptions: true });
    sessionA = await f.createAcademicSession(w.A._id, { status: 'active', isCurrent: true });
    sessionB = await f.createAcademicSession(w.B._id, { status: 'active', isCurrent: true });
  });

  it('creates, updates with version bump, transitions lifecycle & prevents duplicate codes cleanly', async () => {
    const createRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'JEE Annual Program 2026',
        structureCode: 'JEE-2026',
        frequency: 'one_time',
        components: [
          { componentType: 'admission', label: 'Admission Fee', amountMinor: 500000, isOptional: false },
          { componentType: 'tuition', label: 'Tuition Fee', amountMinor: 4500000, isOptional: false },
          { componentType: 'transport', label: 'Bus Pass', amountMinor: 600000, isOptional: true },
        ],
        installmentConfig: {
          enabled: true,
          installmentsCount: 3,
          intervalDays: 60,
          lateFeePolicy: { enabled: true, feeType: 'fixed', amountMinor: 25000, graceDays: 5 },
        },
      },
    });
    assert.equal(createRes.status, 201);
    const created = createRes.body.data;
    assert.equal(created.status, 'draft');
    assert.equal(created.version, 1);
    assert.equal(created.totalAmountMinor, 5600000);
    assert.equal(created.mandatoryAmountMinor, 5000000);

    // Duplicate structureCode inside Institute A -> 409
    const dupRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: 'Duplicate Code',
        structureCode: 'JEE-2026',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 100000 }],
      },
    });
    assert.equal(dupRes.status, 409);

    // Activate -> Update components bumps version -> Deactivate -> Archive -> Further edits blocked (409)
    const actRes = await http.post(`/api/fees/structures/${created._id}/activate`, { as: w.ownerA, body: {} });
    assert.equal(actRes.status, 200);
    assert.equal(actRes.body.data.status, 'active');

    const updRes = await http.patch(`/api/fees/structures/${created._id}`, {
      as: w.ownerA,
      body: {
        components: [
          { componentType: 'admission', label: 'Admission Fee', amountMinor: 500000, isOptional: false },
          { componentType: 'tuition', label: 'Tuition Fee', amountMinor: 4800000, isOptional: false },
        ],
      },
    });
    assert.equal(updRes.status, 200);
    assert.equal(updRes.body.data.version, 2);
    assert.equal(updRes.body.data.totalAmountMinor, 5300000);

    const deactRes = await http.post(`/api/fees/structures/${created._id}/deactivate`, { as: w.ownerA, body: {} });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.data.status, 'inactive');

    const archRes = await http.post(`/api/fees/structures/${created._id}/archive`, { as: w.ownerA, body: {} });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.body.data.status, 'archived');

    const editArchived = await http.patch(`/api/fees/structures/${created._id}`, {
      as: w.ownerA,
      body: { name: 'Should fail' },
    });
    assert.equal(editArchived.status, 409);
  });

  it('enforces RBAC, branch isolation, cross-tenant 404, and validation rules', async () => {
    const sRes = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        branchId: String(w.a2._id),
        academicSessionId: String(sessionA._id),
        name: 'Branch A2 Test Fee',
        structureCode: 'BA2-FEE',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 200000 }],
      },
    });
    assert.equal(sRes.status, 201);
    const a2Id = sRes.body.data._id;

    // Tutor, Student, Parent, SuperAdmin receive 403 on management routes
    for (const caller of [w.tutorA1, w.studentA1, w.parentA1, w.superAdmin]) {
      assert.equal((await http.get('/api/fees/structures', { as: caller })).status, 403);
      assert.equal((await http.post('/api/fees/structures', { as: caller, body: {} })).status, 403);
    }

    // Branch Admin a1 cannot inspect or update Branch a2 fee structure -> 404
    assert.equal((await http.get(`/api/fees/structures/${a2Id}`, { as: w.adminA1 })).status, 404);
    assert.equal((await http.patch(`/api/fees/structures/${a2Id}`, { as: w.adminA1, body: { name: 'Hack' } })).status, 404);

    // Owner B cannot access Institute A structure -> 404, and rejects cross-institute sessionId -> 400
    assert.equal((await http.get(`/api/fees/structures/${a2Id}`, { as: w.ownerB })).status, 404);
    const badFk = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionB._id),
        name: 'Cross Tenant Session Spoof',
        structureCode: 'SPOOF-1',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 100000 }],
      },
    });
    assert.equal(badFk.status, 400);

    // XSS & fractional amount rejected -> 400
    const badFloat = await http.post('/api/fees/structures', {
      as: w.ownerA,
      body: {
        academicSessionId: String(sessionA._id),
        name: '<script>alert(1)</script>',
        structureCode: 'BAD-FLT',
        components: [{ componentType: 'tuition', label: 'Tuition', amountMinor: 10.5 }],
      },
    });
    assert.equal(badFloat.status, 400);
  });
});
