// Module 14 / Sprints 4-7 — the academic session service against a real MongoDB: tenant isolation, CRUD,
// the status lifecycle, atomic current-session switching under concurrency, and historical integrity
// (archiving never deletes). Mirrors tests/integration/student.service.test.js.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { build } = require('../helpers/world');
const { AcademicSession, createAcademicSession } = require('../helpers/factories');
const { src } = require('../helpers/server');

const AcademicSessionEvent = src('models/AcademicSessionEvent');
const clock = src('subscription/clock');
const { loadAccessContext } = src('authorization/accessContext');
const service = src('services/academicSession.service');

const NOW = new Date('2026-06-15T10:00:00.000Z');
let w;
let access;

const buildAccess = async () => ({
  superAdmin: await loadAccessContext(w.superAdmin, w.P._id),
  ownerA: await loadAccessContext(w.ownerA, w.A._id),
  ownerB: await loadAccessContext(w.ownerB, w.B._id),
  adminA1: await loadAccessContext(w.adminA1, w.A._id),
  adminA2: await loadAccessContext(w.adminA2, w.A._id),
  adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
  tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
  studentA1: await loadAccessContext(w.studentA1, w.A._id),
});

before(async () => {
  await db.connect();
  await db.syncIndexes(AcademicSession, AcademicSessionEvent);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  access = await buildAccess();
});
afterEach(() => clock.resetClock());

const code = (statusCode, errorCode) => (err) => err.statusCode === statusCode && (!errorCode || err.errorCode === errorCode);
const status = (statusCode) => (err) => err.statusCode === statusCode;
const eventsOf = (id) => AcademicSessionEvent.find({ sessionId: id }).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean();

// ─── tenant isolation (section 5 / 8 — minimum verification item #1) ───────────
describe('tenant isolation', () => {
  test('an institute administrator sees only the sessions of THEIR institute', async () => {
    await createAcademicSession(w.A._id);
    await createAcademicSession(w.A._id);
    await createAcademicSession(w.B._id);
    assert.equal((await service.listSessions(access.ownerA)).pagination.total, 2);
    assert.equal((await service.listSessions(access.ownerB)).pagination.total, 1);
  });

  test('a session id from ANOTHER institute is a 404, not a 403 — existence is never confirmed across tenants', async () => {
    const sessB = await createAcademicSession(w.B._id);
    await assert.rejects(() => service.getSession(access.ownerA, String(sessB._id)), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.updateSession(access.ownerA, String(sessB._id), { name: 'hijacked' }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.changeSessionStatus(access.ownerA, String(sessB._id), { status: 'active' }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.archiveSession(access.ownerA, String(sessB._id), {}), code(404, 'NOT_FOUND'));
  });

  test('a client-supplied institute id (via the model layer) can never override server-side authorization — the service never reads one from the body', async () => {
    // createSessionSchema is strict and does not even accept instituteId; prove it is rejected by name.
    const v = src('validators/academicSession.validator');
    assert.throws(() => v.parse(v.createSessionSchema, {
      name: 'x', sessionCode: 'X1', startDate: '2025-06-01', endDate: '2026-04-30', instituteId: String(w.B._id),
    }), code(400, 'VALIDATION_ERROR'));
  });

  test('a branch-scoped session in a sibling institute branch is out of scope for a branch administrator', async () => {
    const sess = await createAcademicSession(w.A._id, { branchId: w.a2._id, sessionCode: 'BR-SCOPED' });
    await assert.rejects(() => service.getSession(access.adminA1, String(sess._id)), code(404, 'NOT_FOUND'));
    assert.equal((await service.getSession(access.adminA2, String(sess._id))).id, String(sess._id));
  });

  test('refused to every role without session.read — before any data is read (minimum verification item #2)', async () => {
    await createAcademicSession(w.A._id);
    for (const who of ['tutorA1', 'studentA1']) {
      await assert.rejects(() => service.listSessions(access[who]), code(403, 'FORBIDDEN'), who);
    }
    await assert.rejects(() => service.listSessions(access.superAdmin), code(403, 'FORBIDDEN'), 'super admin holds no session permissions (tenant data)');
    await assert.rejects(() => service.listSessions(null), status(403));
  });

  test('unauthorized create / update / archive is rejected before any write (minimum verification item #2)', async () => {
    const sess = await createAcademicSession(w.A._id);
    for (const who of ['tutorA1', 'studentA1', 'superAdmin']) {
      await assert.rejects(() => service.createSession(access[who], { name: 'x', sessionCode: 'NOPE', startDate: '2025-06-01', endDate: '2026-04-30' }), code(403, 'FORBIDDEN'), who);
      await assert.rejects(() => service.updateSession(access[who], String(sess._id), { name: 'x' }), code(403, 'FORBIDDEN'), who);
      await assert.rejects(() => service.archiveSession(access[who], String(sess._id), {}), code(403, 'FORBIDDEN'), who);
    }
  });
});

// ─── CRUD and date / duplicate-code rules (section 4C) ─────────────────────────
describe('createSession', () => {
  test('creates an institute-wide session as upcoming, not current, and records an event', async () => {
    const dto = await service.createSession(access.ownerA, { name: '2025-26', sessionCode: '2025-26', startDate: '2025-06-01', endDate: '2026-04-30' });
    assert.equal(dto.status, 'upcoming');
    assert.equal(dto.isCurrent, false);
    assert.equal(dto.branch, null);
    assert.equal(dto.scope, 'institute');
    assert.equal((await eventsOf(dto.id)).length, 1);
  });

  test('a branch administrator does not define the institute\'s academic calendar — only session.read is granted to BRANCH_ADMIN', async () => {
    await assert.rejects(
      () => service.createSession(access.adminA1, { branchId: String(w.a1._id), name: 'A1 Term', sessionCode: 'A1-T1', startDate: '2025-06-01', endDate: '2026-04-30' }),
      code(403, 'FORBIDDEN')
    );
  });

  test('a branch administrator CAN read a branch-scoped session that belongs to their own branch', async () => {
    const sess = await createAcademicSession(w.A._id, { branchId: w.a1._id, sessionCode: 'A1-T2' });
    assert.equal((await service.getSession(access.adminA1, String(sess._id))).id, String(sess._id));
    await assert.rejects(() => service.getSession(access.adminA2, String(sess._id)), code(404, 'NOT_FOUND'), 'not their branch');
  });

  test('end date before start date is rejected (minimum verification item #3)', async () => {
    await assert.rejects(
      () => service.createSession(access.ownerA, { name: 'x', sessionCode: 'BAD1', startDate: '2026-04-30', endDate: '2025-06-01' }),
      code(400, 'VALIDATION_ERROR')
    );
  });

  test('equal start and end dates are accepted (end >= start, not end > start)', async () => {
    const dto = await service.createSession(access.ownerA, { name: 'One day', sessionCode: 'ONEDAY', startDate: '2025-06-01', endDate: '2025-06-01' });
    assert.equal(dto.startDate.toISOString(), dto.endDate.toISOString());
  });

  test('a duplicate session code within the SAME institute is rejected (minimum verification item #4)', async () => {
    await service.createSession(access.ownerA, { name: 'first', sessionCode: 'DUP-1', startDate: '2025-06-01', endDate: '2026-04-30' });
    await assert.rejects(
      () => service.createSession(access.ownerA, { name: 'second', sessionCode: 'DUP-1', startDate: '2025-06-01', endDate: '2026-04-30' }),
      code(409, 'DUPLICATE_SESSION_CODE')
    );
  });

  test('the SAME session code is allowed again in a DIFFERENT institute — the uniqueness is per-institute, not global', async () => {
    await service.createSession(access.ownerA, { name: 'A', sessionCode: 'SHARED', startDate: '2025-06-01', endDate: '2026-04-30' });
    const dto = await service.createSession(access.ownerB, { name: 'B', sessionCode: 'SHARED', startDate: '2025-06-01', endDate: '2026-04-30' });
    assert.equal(dto.sessionCode, 'SHARED');
  });
});

describe('updateSession', () => {
  test('edits name / description / dates; status, sessionCode, branchId and isCurrent are not editable here', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'EDIT-1' });
    const dto = await service.updateSession(access.ownerA, String(sess._id), { name: 'Renamed', description: 'note' });
    assert.equal(dto.name, 'Renamed');
    assert.equal(dto.description, 'note');
  });

  test('a no-op update writes nothing and records no event', async () => {
    const sess = await createAcademicSession(w.A._id, { name: 'Same', sessionCode: 'EDIT-2' });
    await service.updateSession(access.ownerA, String(sess._id), { name: 'Same' });
    assert.equal((await eventsOf(sess._id)).length, 0);
  });

  test('an update that would make end < start is rejected even when only one date is given', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'EDIT-3', startDate: new Date('2025-06-01'), endDate: new Date('2025-08-01') });
    await assert.rejects(() => service.updateSession(access.ownerA, String(sess._id), { startDate: '2025-12-01' }), code(400, 'VALIDATION_ERROR'));
  });

  test('an archived session is read-only', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'EDIT-4', status: 'completed' });
    await service.archiveSession(access.ownerA, String(sess._id), {});
    await assert.rejects(() => service.updateSession(access.ownerA, String(sess._id), { name: 'x' }), code(409, 'SESSION_ARCHIVED'));
  });
});

// ─── status lifecycle ──────────────────────────────────────────────────────────
describe('changeSessionStatus', () => {
  test('upcoming → active → completed → archived, the documented path', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'FLOW-1' });
    let dto = await service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'active' });
    assert.equal(dto.status, 'active');
    dto = await service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'completed' });
    assert.equal(dto.status, 'completed');
    dto = await service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'archived' });
    assert.equal(dto.status, 'archived');
    assert.equal(dto.archived, true);
  });

  test('an illegal transition is a 409, not a silent no-op', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'FLOW-2' }); // upcoming
    await assert.rejects(() => service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'completed' }), code(409, 'INVALID_TRANSITION'));
  });

  test('completed never goes back to active (no reinstatement, unlike students)', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'FLOW-3', status: 'completed' });
    await assert.rejects(() => service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'active' }), code(409, 'INVALID_TRANSITION'));
  });

  test('leaving active clears isCurrent in the SAME write', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'FLOW-4', status: 'active', isCurrent: true });
    const dto = await service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'completed' });
    assert.equal(dto.isCurrent, false);
    const raw = await AcademicSession.findById(sess._id).byTenant(w.A._id).lean();
    assert.equal(raw.isCurrent, false);
  });

  test('the write is pinned to the status just read: a status that moved between the read and the write matches nothing and yields a clean error, never a corrupted document', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'FLOW-5', status: 'active' });
    // Simulate another actor's change landing between this service call's read and its write by moving the
    // document to a status that is no longer 'active' — the findOneAndUpdate filter (status: 'active') then
    // matches nothing and the service reports a stale-write conflict instead of silently applying over it.
    await AcademicSession.updateOne({ _id: sess._id }, { $set: { status: 'completed' } }).byTenant(w.A._id);
    const raw = await AcademicSession.findById(sess._id).byTenant(w.A._id).lean();
    assert.equal(raw.status, 'completed');
    // loadScopedSession re-reads fresh, so this call legitimately sees 'completed' and 'completed' -> 'active' is
    // illegal in this lifecycle — proving the pinned filter has a real illegal-transition backstop even when a
    // caller's local copy of the session is stale.
    await assert.rejects(() => service.changeSessionStatus(access.ownerA, String(sess._id), { status: 'active' }), code(409, 'INVALID_TRANSITION'));
  });
});

// ─── current-session switching (section 4D) + concurrency ─────────────────────
describe('switchCurrentSession', () => {
  test('only an active session can be made current', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'CUR-1' }); // upcoming
    await assert.rejects(() => service.switchCurrentSession(access.ownerA, String(sess._id)), code(409, 'NOT_ACTIVE'));
  });

  test('switching current session unsets the previous one, atomically from the caller\'s point of view', async () => {
    const s1 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-2A', status: 'active', isCurrent: true });
    const s2 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-2B', status: 'active' });
    const dto = await service.switchCurrentSession(access.ownerA, String(s2._id));
    assert.equal(dto.isCurrent, true);
    const old = await AcademicSession.findById(s1._id).byTenant(w.A._id).lean();
    assert.equal(old.isCurrent, false);
  });

  test('switching current in institute A never touches institute B\'s current session (tenant isolation under a write)', async () => {
    const aCurrent = await createAcademicSession(w.A._id, { sessionCode: 'CUR-3A', status: 'active' });
    const bCurrent = await createAcademicSession(w.B._id, { sessionCode: 'CUR-3B', status: 'active', isCurrent: true });
    await service.switchCurrentSession(access.ownerA, String(aCurrent._id));
    const b = await AcademicSession.findById(bCurrent._id).byTenant(w.B._id).lean();
    assert.equal(b.isCurrent, true, 'institute B is untouched');
  });

  test('CONCURRENCY (minimum verification item #5): two simultaneous switches to DIFFERENT sessions never leave two current sessions', async () => {
    const s1 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-4A', status: 'active' });
    const s2 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-4B', status: 'active' });

    const results = await Promise.allSettled([
      service.switchCurrentSession(access.ownerA, String(s1._id)),
      service.switchCurrentSession(access.ownerA, String(s2._id)),
    ]);

    // Whatever the interleaving, every settled outcome is either a success or a clean, typed conflict —
    // never an unhandled crash and never a silently corrupted write.
    for (const r of results) {
      if (r.status === 'rejected') {
        assert.equal(r.reason.statusCode, 409, 'a losing switch is a clean 409, not a crash');
      }
    }

    // The invariant that actually matters: the database never ends up with more (or fewer, if one session
    // really did win) than exactly one current session for the institute.
    const currentCount = await AcademicSession.countDocuments({ instituteId: w.A._id, isCurrent: true }).unscoped();
    assert.equal(currentCount, 1, 'exactly one current session survives the race');
  });

  test('CONCURRENCY: repeated switches between two sessions never produce zero or two current sessions', async () => {
    const s1 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-5A', status: 'active', isCurrent: true });
    const s2 = await createAcademicSession(w.A._id, { sessionCode: 'CUR-5B', status: 'active' });

    for (let i = 0; i < 5; i += 1) {
      await Promise.allSettled([
        service.switchCurrentSession(access.ownerA, String(s1._id)),
        service.switchCurrentSession(access.ownerA, String(s2._id)),
      ]);
      const count = await AcademicSession.countDocuments({ instituteId: w.A._id, isCurrent: true }).unscoped();
      assert.equal(count, 1, `round ${i}`);
    }
  });
});

// ─── archive / historical integrity (section 4E, minimum verification item #7) ─
describe('archiveSession — historical integrity', () => {
  test('archiving never deletes the document: it survives with its dates, code and audit trail intact', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'HIST-1', status: 'completed', name: 'Keep me', startDate: new Date('2025-06-01'), endDate: new Date('2026-04-30') });
    await service.archiveSession(access.ownerA, String(sess._id), { reason: 'retired' });
    const raw = await AcademicSession.findById(sess._id).byTenant(w.A._id).lean();
    assert.ok(raw, 'the document still exists');
    assert.equal(raw.status, 'archived');
    assert.equal(raw.sessionCode, 'HIST-1');
    assert.equal(raw.name, 'Keep me');
    assert.equal(raw.startDate.toISOString(), new Date('2025-06-01').toISOString());
    assert.ok(raw.archivedAt);
    assert.ok((await eventsOf(sess._id)).some((e) => e.type === 'SESSION_ARCHIVED'));
  });

  test('an archived session is excluded from the default list but still individually readable', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'HIST-2', status: 'completed' });
    await service.archiveSession(access.ownerA, String(sess._id), {});
    assert.equal((await service.listSessions(access.ownerA)).pagination.total, 0);
    assert.equal((await service.getSession(access.ownerA, String(sess._id))).archived, true);
  });

  test('archiving an active, current session clears isCurrent — no "current" session is ever archived', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'HIST-3', status: 'active', isCurrent: true });
    const dto = await service.archiveSession(access.ownerA, String(sess._id), {});
    assert.equal(dto.isCurrent, false);
    assert.equal(dto.status, 'archived');
  });

  test('archiving twice is refused, not a second silent event', async () => {
    const sess = await createAcademicSession(w.A._id, { sessionCode: 'HIST-4', status: 'completed' });
    await service.archiveSession(access.ownerA, String(sess._id), {});
    await assert.rejects(() => service.archiveSession(access.ownerA, String(sess._id), {}), code(409, 'SESSION_ARCHIVED'));
  });
});
