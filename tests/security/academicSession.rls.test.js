// Module 14 / Sprint 7 — tenant isolation ("RLS") of Academic Sessions.
//
// MongoDB has no row-level security; the application's equivalent is the `tenantScope` plugin: a query
// without an explicit tenant (.byTenant(id)) or an explicit bypass (.unscoped(), skipTenantScope) THROWS.
// This file proves the academic session service uses it correctly and that a hostile request can never
// cross a tenant boundary:
//
//   STATIC       the service never bypasses the tenant guard (no .unscoped(), no skipTenantScope anywhere);
//                every byTenant(...) call is given access.instituteId — never a value from the request
//   DYNAMIC      a crafted id, a crafted branchId, a crafted X-Institute-Id-style attempt and a direct
//                model query without .byTenant() all fail the way the design promises (404 or a thrown
//                TenantScopeError) — never a cross-tenant read or write

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { AcademicSession, createAcademicSession } = require('../helpers/factories');
const { src, serverDir } = require('../helpers/server');

const AcademicSessionEvent = src('models/AcademicSessionEvent');
const { TenantScopeError } = src('utils/schema/tenantScope');
const { loadAccessContext } = src('authorization/accessContext');
const service = src('services/academicSession.service');

const read = (rel) => fs.readFileSync(path.join(serverDir, 'src', rel), 'utf8');

let w;
let access;

before(async () => {
  await db.connect();
  await db.syncIndexes(AcademicSession, AcademicSessionEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  w = await build();
  access = { ownerA: await loadAccessContext(w.ownerA, w.A._id), ownerB: await loadAccessContext(w.ownerB, w.B._id) };
});

// ─── static ───────────────────────────────────────────────────────────────────
describe('static: the service never bypasses the tenant guard', () => {
  const SERVICE = read('services/academicSession.service.js');
  const POLICY = read('services/academicSession.policy.js');

  test('.unscoped() and skipTenantScope do not appear anywhere in the session service or policy', () => {
    for (const code of [SERVICE, POLICY]) {
      assert.ok(!/\.unscoped\(\)/.test(code));
      assert.ok(!/skipTenantScope/.test(code));
    }
  });

  test('every .byTenant(...) call in the service is given access.instituteId', () => {
    const args = [...SERVICE.matchAll(/\.byTenant\(([^)]*)\)/g)].map((m) => m[1].trim());
    assert.ok(args.length >= 6, `found only ${args.length} byTenant calls`);
    for (const a of args) assert.equal(a, 'access.instituteId', `byTenant(${a})`);
  });

  test('the model itself declares instituteId immutable — a write can never move a session to another tenant', () => {
    const MODEL = read('models/AcademicSession.js');
    assert.match(MODEL, /instituteId:\s*\{[^}]*immutable:\s*true/s);
  });
});

// ─── dynamic ────────────────────────────────────────────────────────────────────
describe('dynamic: direct model access without a tenant throws (deny by default)', () => {
  test('AcademicSession.find({}) without .byTenant() or .unscoped() throws TenantScopeError', async () => {
    await assert.rejects(() => AcademicSession.find({}).lean(), (err) => err instanceof TenantScopeError);
  });

  test('a filter on instituteId supplied by the CALLER cannot widen the scope — $and pins the real tenant', async () => {
    const other = await createAcademicSession(w.B._id);
    // Attempt the classic NoSQL-injection shape: ask for B's own institute id as if it were a filter field.
    const rows = await AcademicSession.find({ instituteId: w.B._id }).byTenant(w.A._id).lean();
    assert.deepEqual(rows, [], 'the hostile filter is ANDed with the real tenant, not replaced by it');
    assert.ok(await AcademicSession.findById(other._id).byTenant(w.B._id).lean(), 'the session really exists, just not in A');
  });
});

describe('dynamic: a hostile id or branchId can never cross an institute boundary through the service', () => {
  test('reading, editing, changing status, setting current or archiving a sibling institute\'s session is 404', async () => {
    const theirs = await createAcademicSession(w.B._id, { status: 'active' });
    const id = String(theirs._id);
    const attempts = [
      () => service.getSession(access.ownerA, id),
      () => service.updateSession(access.ownerA, id, { name: 'hijacked' }),
      () => service.changeSessionStatus(access.ownerA, id, { status: 'completed' }),
      () => service.switchCurrentSession(access.ownerA, id),
      () => service.archiveSession(access.ownerA, id, {}),
    ];
    for (const attempt of attempts) {
      await assert.rejects(attempt, (err) => err.statusCode === 404);
    }
    // Prove nothing actually changed in B.
    const raw = await AcademicSession.findById(theirs._id).byTenant(w.B._id).lean();
    assert.equal(raw.status, 'active');
    assert.equal(raw.name, theirs.name);
    assert.equal(raw.isCurrent, false);
  });

  test('naming a sibling institute\'s branch as branchId on create is 404, not a cross-tenant session', async () => {
    await assert.rejects(
      () => service.createSession(access.ownerA, { branchId: String(w.b1._id), name: 'x', sessionCode: 'ATTACK-1', startDate: '2025-06-01', endDate: '2026-04-30' }),
      (err) => err.statusCode === 404
    );
    assert.equal(await AcademicSession.countDocuments({ sessionCode: 'ATTACK-1' }).unscoped(), 0, 'nothing was created');
  });

  test('switching current session in institute A can never flip a session that lives in institute B', async () => {
    const mine = await createAcademicSession(w.A._id, { status: 'active' });
    const theirs = await createAcademicSession(w.B._id, { status: 'active', isCurrent: true });
    await service.switchCurrentSession(access.ownerA, String(mine._id));
    const stillTheirs = await AcademicSession.findById(theirs._id).byTenant(w.B._id).lean();
    assert.equal(stillTheirs.isCurrent, true, 'B\'s current session is untouched by A\'s switch');
  });
});
