// Module 09 / Sprint 04 — the admission (enrollment) workflow against a real MongoDB:
//   validate → scope → permission → PLAN → admission number → ONE insert → verify the plan → audit event
// including everything that must NOT happen: no client-chosen number or status, no admission over the plan limit — even under a race — no duplicate
// student — even from simultaneous requests — no orphan, no account.

const { test, before, after, beforeEach, afterEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const { recordQueries } = require('../helpers/queryLog');
const { build } = require('../helpers/world');
const { Student, Branch, User, Membership, Subscription, PlanEntitlement, createStudent, createPlan, provisionSubscription } = require('../helpers/factories');
const { src } = require('../helpers/server');

const StudentEvent = src('models/StudentEvent');
const Counter = src('models/Counter');
const SubscriptionEvent = src('models/SubscriptionEvent');
const clock = src('subscription/clock');
const usage = src('subscription/usage');
const { loadAccessContext } = src('authorization/accessContext');
const { ROLES } = src('authorization/roles');
const { ROLE_PERMISSIONS } = src('authorization/permissions');
const { formatAdmissionNumber, nextAdmissionNumber, counterKey, admissionYear, PREFIX } = src('student/admission');
const service = src('services/student.service');

const NOW = new Date('2026-06-15T10:00:00.000Z');
let w;
let plan;
let access;
let n;

const buildAccess = async () => ({
  superAdmin: await loadAccessContext(w.superAdmin, w.P._id),
  ownerA: await loadAccessContext(w.ownerA, w.A._id),
  ownerB: await loadAccessContext(w.ownerB, w.B._id),
  adminA1: await loadAccessContext(w.adminA1, w.A._id),
  adminA2: await loadAccessContext(w.adminA2, w.A._id),
  adminNoBranch: await loadAccessContext(w.adminNoBranch, w.A._id),
  tutorA1: await loadAccessContext(w.tutorA1, w.A._id),
  studentA1: await loadAccessContext(w.studentA1, w.A._id),
  parentA1: await loadAccessContext(w.parentA1, w.A._id),
});

before(async () => {
  await db.connect();
  await db.syncIndexes(Student, StudentEvent, Counter, SubscriptionEvent, Subscription, Branch);
});
after(db.disconnect);
beforeEach(async () => {
  await db.clear();
  clock.setClock(() => NOW);
  w = await build();
  plan = await createPlan({ code: 'ROOMY' }, { 'branches.max': 10, 'students.max': 100, 'tutors.max': 10, 'admins.max': 10 });
  await provisionSubscription(w.A._id, plan);
  await provisionSubscription(w.B._id, plan);
  access = await buildAccess();
  n = 0;
});
afterEach(() => clock.resetClock());

/** Digits as letters: a name may not contain digits (the validator refuses them), but every test person must still be distinct. */
const letters = (i) => String(i).split('').map((d) => 'abcdefghij'[d]).join('');

/** A new, distinct person every time (so only the tests about duplicates ever collide). */
const person = (overrides = {}) => {
  n += 1;
  return { branchId: String(w.a1._id), firstName: `Stud${letters(n)}`, lastName: 'Admitted', phone: `98${String(10000000 + n)}`, ...overrides };
};
const admit = (who, overrides) => service.createStudent(access[who], person(overrides));
const counterDoc = () => Counter.findOne({ key: 'admission:2026' }).byTenant(w.A._id).lean();
const everyStudent = () => Student.find({}).byTenant(w.A._id).select('+searchTerms +dedupeKey').sort({ _id: 1 }).lean();
const eventsOf = (id) => StudentEvent.find({ studentId: id }).byTenant(w.A._id).sort({ createdAt: 1, _id: 1 }).lean();
const code = (statusCode, errorCode) => (err) => err.statusCode === statusCode && err.errorCode === errorCode;
const status = (c) => (err) => err.statusCode === c;
const setLimit = async (limit) => {
  await PlanEntitlement.updateOne({ planId: plan._id, key: 'students.max' }, { $set: { limit } });
  access = await buildAccess(); // the subscription context is memoized per request object
};
const REAL_METER = (instituteId) => Student.countDocuments({ status: { $in: Student.OCCUPYING_STATUSES }, archivedAt: null }).byTenant(instituteId);

// ─── the admission number policy (pure) ───────────────────────────────────────
describe('the admission number', () => {
  test('STU-<year>-<sequence>, zero-padded to four digits and growing beyond', () => {
    assert.equal(formatAdmissionNumber(2026, 1), 'STU-2026-0001');
    assert.equal(formatAdmissionNumber(2026, 42), 'STU-2026-0042');
    assert.equal(formatAdmissionNumber(2026, 9999), 'STU-2026-9999');
    assert.equal(formatAdmissionNumber(2026, 10000), 'STU-2026-10000');
    assert.equal(PREFIX, 'STU');
    assert.ok(formatAdmissionNumber(2026, 99999999).length <= 30, 'always fits the field');
  });

  test('the year is the year of the admission DATE (a calendar day at 00:00 UTC)', () => {
    assert.equal(admissionYear(new Date('2025-12-31T00:00:00Z')), 2025);
    assert.equal(admissionYear(new Date('2026-01-01T00:00:00Z')), 2026);
    assert.equal(counterKey(2026), 'admission:2026');
  });

  test('numbers are issued per institute and per year, in order', async () => {
    assert.equal(await nextAdmissionNumber(w.A._id, new Date('2026-03-01')), 'STU-2026-0001');
    assert.equal(await nextAdmissionNumber(w.A._id, new Date('2026-04-01')), 'STU-2026-0002');
    assert.equal(await nextAdmissionNumber(w.A._id, new Date('2025-04-01')), 'STU-2025-0001');
    assert.equal(await nextAdmissionNumber(w.B._id, new Date('2026-03-01')), 'STU-2026-0001');
  });
});

// ─── the happy path ───────────────────────────────────────────────────────────
describe('admitting a student', () => {
  test('creates ONE record with the server\'s admission number, status active and an open enrollment — and returns it', async () => {
    const dto = await service.createStudent(access.ownerA, { branchId: String(w.a1._id), firstName: ' Ravi ', lastName: 'Sharma', phone: '+91 98765-43210', email: ' Ravi@Example.TEST ', grade: 'Class 11' });
    assert.equal(dto.admissionNumber, 'STU-2026-0001');
    assert.deepEqual([dto.status, dto.firstName, dto.phone, dto.email, dto.grade, dto.branch.name], ['active', 'Ravi', '9876543210', 'ravi@example.test', 'Class 11', 'A Main']);
    assert.deepEqual(dto.enrollment.open, true);
    assert.equal(dto.admissionDate.toISOString(), '2026-06-15T00:00:00.000Z', 'today, from the server clock');

    const [stored] = await everyStudent();
    assert.equal(String(stored.instituteId), String(w.A._id));
    assert.equal(String(stored.branchId), String(w.a1._id));
    assert.equal(String(stored.createdBy), String(w.ownerA._id));
    assert.equal(stored.enrollments.length, 1);
    assert.deepEqual([String(stored.enrollments[0].branchId), stored.enrollments[0].endedAt, String(stored.enrollments[0].startedBy)], [String(w.a1._id), null, String(w.ownerA._id)]);
    assert.equal(stored.enrollments[0].startedAt.toISOString(), NOW.toISOString());
    assert.ok(stored.searchTerms.includes('ravi') && stored.searchTerms.includes('stu-2026-0001'));
    assert.match(stored.dedupeKey, /^[0-9a-f]{64}$/);
  });

  test('the second admission gets the next number; another institute starts its own sequence', async () => {
    assert.equal((await admit('ownerA')).admissionNumber, 'STU-2026-0001');
    assert.equal((await admit('ownerA')).admissionNumber, 'STU-2026-0002');
    assert.equal((await service.createStudent(access.ownerB, person({ branchId: String(w.b1._id) }))).admissionNumber, 'STU-2026-0001');
  });

  test('the year follows the admission date: a 2025 admission is numbered in the 2025 sequence', async () => {
    assert.equal((await admit('ownerA', { admissionDate: '2025-03-01' })).admissionNumber, 'STU-2025-0001');
    assert.equal((await admit('ownerA')).admissionNumber, 'STU-2026-0001');
    assert.equal((await admit('ownerA', { admissionDate: '2025-09-01' })).admissionNumber, 'STU-2025-0002');
  });

  test('the sequence passes 9999 gracefully', async () => {
    await Counter.create({ instituteId: w.A._id, key: 'admission:2026', seq: 9999 });
    assert.equal((await admit('ownerA')).admissionNumber, 'STU-2026-10000');
  });

  test('the minimum: a name, a branch and one way to reach the student', async () => {
    const dto = await service.createStudent(access.ownerA, { branchId: String(w.a1._id), firstName: 'Meera', email: 'meera@example.test' });
    assert.deepEqual([dto.lastName, dto.phone, dto.grade, dto.gender, dto.dateOfBirth], ['', '', '', null, null]);
  });

  test('a record is NOT an account: no user, no membership, no password is created', async () => {
    const before = await Promise.all([User.countDocuments({}), Membership.countDocuments({}).unscoped()]);
    await admit('ownerA');
    assert.deepEqual(await Promise.all([User.countDocuments({}), Membership.countDocuments({}).unscoped()]), before);
  });

  test('records ONE STUDENT_CREATED event: the actor, the ids — no personal value', async () => {
    const dto = await admit('adminA1', { firstName: 'Secretname', phone: '9811122233' });
    const events = await eventsOf(dto.id);
    assert.deepEqual(events.map((e) => e.type), ['STUDENT_CREATED']);
    assert.deepEqual([events[0].actorRole, String(events[0].actorId), String(events[0].branchId)], ['BRANCH_ADMIN', String(w.adminA1._id), String(w.a1._id)]);
    assert.ok(!JSON.stringify(events).includes('Secretname') && !JSON.stringify(events).includes('9811122233'));
  });

  test('a branch administrator admits into their own branch; an institute administrator into any', async () => {
    assert.equal((await admit('adminA1')).branch.name, 'A Main');
    assert.equal((await admit('adminA2', { branchId: String(w.a2._id) })).branch.name, 'A North');
    assert.equal((await admit('ownerA', { branchId: String(w.a3._id) })).branch.name, 'A South');
  });
});

// ─── what the client cannot decide ────────────────────────────────────────────
describe('the server decides — the request cannot', () => {
  test('server-controlled fields in the body are refused by name (400): admission number, status, institute, enrollments, audit fields, plan, limit, usage', async () => {
    const forbidden = ['admissionNumber', 'status', 'instituteId', 'enrollments', 'archivedAt', 'archivedBy', 'createdBy', 'updatedBy', 'searchTerms', 'dedupeKey',
      'userId', 'password', 'role', 'plan', 'limit', 'usage', 'capacity', 'subscription', '_id', 'id', 'createdAt'];
    for (const key of forbidden) {
      await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), [key]: 'x' }), (err) => err.statusCode === 400 && err.fieldErrors[key] === 'This field is not allowed.', key);
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 0);
    assert.equal(await counterDoc(), null, 'not one number was consumed by all those refusals');
  });

  test('the institute is the session\'s: an instituteId naming another tenant is refused, never followed', async () => {
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), instituteId: String(w.B._id) }), status(400));
    assert.equal(await Student.countDocuments({}).byTenant(w.B._id), 0);
  });

  test('the status of a new student is always active', async () => {
    assert.equal((await admit('ownerA')).status, 'active');
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), status: 'completed' }), status(400));
  });
});

// ─── validation ───────────────────────────────────────────────────────────────
describe('validation', () => {
  test('a first name and a branch are required; the errors say so on the field', async () => {
    await assert.rejects(() => service.createStudent(access.ownerA, { phone: '9876543210' }), (err) => err.statusCode === 400 && !!err.fieldErrors.firstName && !!err.fieldErrors.branchId);
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), firstName: '' }), (err) => !!err.fieldErrors.firstName);
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), branchId: null }), (err) => err.fieldErrors.branchId === 'Choose a branch.');
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), branchId: 'nope' }), (err) => err.fieldErrors.branchId === 'Choose a branch.');
  });

  test('a phone number or an e-mail is required', async () => {
    await assert.rejects(() => service.createStudent(access.ownerA, { branchId: String(w.a1._id), firstName: 'Meera' }), (err) => err.statusCode === 400 && !!err.fieldErrors.phone);
    await assert.rejects(() => service.createStudent(access.ownerA, { branchId: String(w.a1._id), firstName: 'Meera', phone: '', email: '' }), (err) => !!err.fieldErrors.phone);
  });

  test('field rules are the edit rules: names, dates, phone, e-mail, PIN code', async () => {
    for (const [field, value] of [['firstName', 'R4vi'], ['lastName', '<b>'], ['dateOfBirth', '2026-02-30'], ['dateOfBirth', '2999-01-01'], ['phone', '123'], ['email', 'nope'], ['gender', 'x'],
      ['admissionDate', '2999-01-01'], ['admissionDate', 'yesterday']]) {
      await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), [field]: value }), (err) => err.statusCode === 400 && !!err.fieldErrors[field], `${field}=${value}`);
    }
    await assert.rejects(() => service.createStudent(access.ownerA, { ...person(), address: { pincode: '12' } }), (err) => !!err.fieldErrors['address.pincode']);
  });

  test('anything that is not an object is refused', async () => {
    for (const bad of [null, undefined, 'x', 5, []]) await assert.rejects(() => service.createStudent(access.ownerA, bad), status(400), String(bad));
  });

  test('a refused request writes nothing and consumes no admission number', async () => {
    for (const body of [{ ...person(), firstName: '' }, { ...person(), admissionNumber: 'STU-1' }, { ...person(), phone: '' }]) {
      await assert.rejects(() => service.createStudent(access.ownerA, body), status(400));
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 0);
    assert.equal(await counterDoc(), null);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 0);
  });
});

// ─── scope and authorization ──────────────────────────────────────────────────
describe('scope and authorization of an admission', () => {
  test('a branch administrator cannot admit into a sibling branch, another tenant\'s branch, or a branch that does not exist — all the same 404', async () => {
    const outcomes = [];
    for (const branchId of [String(w.a2._id), String(w.b1._id), '64b64b64b64b64b64b64b64b']) {
      await assert.rejects(() => admit('adminA1', { branchId }), (err) => { outcomes.push(`${err.statusCode}|${err.message}`); return err.statusCode === 404; });
    }
    assert.equal(new Set(outcomes).size, 1);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 0);
    assert.equal(await counterDoc(), null);
  });

  test('an institute administrator cannot admit into another institute\'s branch (404)', async () => {
    await assert.rejects(() => admit('ownerA', { branchId: String(w.b1._id) }), code(404, 'NOT_FOUND'));
    await assert.rejects(() => service.createStudent(access.ownerB, person({ branchId: String(w.a1._id) })), code(404, 'NOT_FOUND'));
    assert.equal(await Student.countDocuments({}).unscoped(), 0);
  });

  test('a branch administrator with no branch grant can admit nowhere', async () => {
    await assert.rejects(() => admit('adminNoBranch'), code(404, 'NOT_FOUND'));
  });

  test('roles without student.create are refused (403) BEFORE anything is read — zero queries', async () => {
    for (const who of ['superAdmin', 'tutorA1', 'studentA1', 'parentA1']) {
      const { ops } = await recordQueries(() => assert.rejects(() => admit(who), code(403, 'FORBIDDEN'), who));
      assert.deepEqual(ops, [], `${who} caused ${ops.map((o) => `${o.collection}.${o.method}`).join(', ')}`);
    }
    await assert.rejects(() => service.createStudent(null, person()), status(403));
    assert.equal(await Student.countDocuments({}).unscoped(), 0);
  });

  test('the branch status gate: suspended → institute administrators only; archived → nobody', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { status: 'suspended' }).byTenant(w.A._id);
    await assert.rejects(() => admit('adminA1'), code(403, 'BRANCH_SUSPENDED'));
    assert.equal((await admit('ownerA')).status, 'active');
    await Branch.updateOne({ _id: w.a1._id }, { status: 'archived' }).byTenant(w.A._id);
    for (const who of ['adminA1', 'ownerA']) await assert.rejects(() => admit(who), code(403, 'BRANCH_ARCHIVED'), who);
  });

  test('a creator who may not VIEW personal details can still admit — and the answer omits them', async () => {
    const held = ROLE_PERMISSIONS[ROLES.BRANCH_ADMIN];
    held.delete('student.view_sensitive_fields');
    try {
      const dto = await admit('adminA1', { phone: '9811122233', email: 'secret@example.test' });
      for (const key of ['phone', 'email', 'dateOfBirth', 'gender', 'address']) assert.ok(!Object.hasOwn(dto, key), key);
      assert.ok(!JSON.stringify(dto).includes('9811122233'));
    } finally {
      held.add('student.view_sensitive_fields');
    }
    assert.equal((await Student.findOne({}).byTenant(w.A._id).lean()).phone, '9811122233', 'it was stored');
  });
});

// ─── the plan ─────────────────────────────────────────────────────────────────
describe('subscription limits are enforced on the server', () => {
  test('admissions succeed up to the limit and the next is refused with PLAN_LIMIT_REACHED and the safe numbers', async () => {
    await setLimit(3);
    for (let i = 0; i < 3; i += 1) await admit('ownerA');
    await assert.rejects(() => admit('ownerA'), (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED' && err.details.limit === 3 && err.details.used === 3);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 3);
  });

  test('a refused admission consumes no admission number and records no event', async () => {
    await setLimit(1);
    await admit('ownerA');
    const seq = (await counterDoc()).seq;
    await assert.rejects(() => admit('ownerA'), code(403, 'PLAN_LIMIT_REACHED'));
    assert.equal((await counterDoc()).seq, seq, 'the sequence did not move');
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 1);
  });

  test('a plan that does not include students (limit 0) says so', async () => {
    await setLimit(0);
    await assert.rejects(() => admit('ownerA'), (err) => err.errorCode === 'PLAN_LIMIT_REACHED' && /not included in your current plan/.test(err.message) && err.details.limit === 0);
  });

  test('an unlimited plan never refuses', async () => {
    await setLimit(null);
    for (let i = 0; i < 6; i += 1) await admit('ownerA');
    assert.equal(await usage.getUsage(w.A._id, 'students'), 6);
  });

  test('ended and archived students free their seat; reinstating takes it back', async () => {
    await setLimit(2);
    const first = await admit('ownerA');
    await admit('ownerA');
    await assert.rejects(() => admit('ownerA'), code(403, 'PLAN_LIMIT_REACHED'));
    await service.changeStudentStatus(access.ownerA, first.id, { status: 'withdrawn' });
    assert.equal((await admit('ownerA')).status, 'active', 'the withdrawn student freed a seat');
    await assert.rejects(() => service.changeStudentStatus(access.ownerA, first.id, { status: 'active' }), code(403, 'PLAN_LIMIT_REACHED'));
  });

  test('another institute\'s students never count toward this institute\'s limit', async () => {
    await setLimit(2);
    for (let i = 0; i < 5; i += 1) await createStudent(w.B._id, w.b1._id);
    await admit('ownerA');
    await admit('ownerA');
    await assert.rejects(() => admit('ownerA'), code(403, 'PLAN_LIMIT_REACHED'));
  });

  test('without an entitled subscription nobody can be admitted — each reason has its own code', async () => {
    const reset = async (overrides) => {
      await db.mongoose.connection.collection('subscriptions').deleteMany({ instituteId: w.A._id });
      if (overrides) await provisionSubscription(w.A._id, plan, overrides);
      access = await buildAccess();
    };
    await reset(null);
    await assert.rejects(() => admit('ownerA'), code(403, 'SUBSCRIPTION_REQUIRED'));
    await reset({ status: 'paused', pausedAt: NOW });
    await assert.rejects(() => admit('ownerA'), code(403, 'SUBSCRIPTION_PAUSED'));
    await reset({ status: 'expired', endedAt: new Date('2026-06-01'), currentPeriodStart: new Date('2026-01-01'), currentPeriodEnd: new Date('2026-05-01') });
    await assert.rejects(() => admit('ownerA'), (err) => err.statusCode === 403 && ['SUBSCRIPTION_INACTIVE', 'TRIAL_EXPIRED', 'SUBSCRIPTION_REQUIRED'].includes(err.errorCode));
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 0);
  });

  test('a free trial may admit (it is an entitled state)', async () => {
    await db.mongoose.connection.collection('subscriptions').deleteMany({ instituteId: w.A._id });
    await provisionSubscription(w.A._id, plan, { status: 'trialing', trialStart: new Date('2026-06-10'), trialEnd: new Date('2026-06-24'), currentPeriodStart: null, currentPeriodEnd: null });
    access = await buildAccess();
    assert.equal((await admit('ownerA')).status, 'active');
  });

  test('a race the pre-check cannot see is caught AFTER the write: the record is removed, the limit holds, nothing is left behind', async () => {
    await setLimit(3);
    await admit('ownerA');
    // the pre-check sees 1 of 3 (room); once the insert has landed, competing requests have taken the remaining seats (4 of 3 including this one)
    let calls = 0;
    usage.registerMeter('students', async () => { calls += 1; return calls === 1 ? 1 : 4; }, { replace: true });
    try {
      await assert.rejects(() => admit('ownerA'), (err) => err.statusCode === 403 && err.errorCode === 'PLAN_LIMIT_REACHED');
      assert.equal(calls, 2, 'a count before the write and a count after it');
    } finally {
      usage.registerMeter('students', REAL_METER, { replace: true });
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1, 'the over-limit record was removed again');
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 1, 'and no event was recorded for it');
    assert.equal((await counterDoc()).seq, 2, 'the number it took stays used: a gap, never a duplicate');
  });

  test('if usage cannot be verified after the write, the admission is undone (deny by default)', async () => {
    await setLimit(5);
    let calls = 0;
    usage.registerMeter('students', async () => { calls += 1; return calls === 1 ? 0 : -1; }, { replace: true });
    try {
      await assert.rejects(() => admit('ownerA'), code(403, 'USAGE_UNKNOWN'));
    } finally {
      usage.registerMeter('students', REAL_METER, { replace: true });
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 0);
  });
});

// ─── duplicates ───────────────────────────────────────────────────────────────
describe('duplicate admissions', () => {
  const ravi = (overrides) => person({ firstName: 'Ravi', lastName: 'Sharma', ...overrides });

  test('the same name and date of birth cannot be admitted twice (409 DUPLICATE_STUDENT) — however the name is typed', async () => {
    await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' }));
    for (const variant of [{}, { firstName: ' RAVI ', lastName: 'sharma' }, { firstName: 'Rävi' }, { phone: '9000000099' }, { branchId: String(w.a2._id) }]) {
      await assert.rejects(() => service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05', ...variant })), code(409, 'DUPLICATE_STUDENT'), JSON.stringify(variant));
    }
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1);
  });

  test('a different date of birth, a middle name, or another institute: a different student', async () => {
    await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' }));
    await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-06' }));
    await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05', middleName: 'Kumar' }));
    await service.createStudent(access.ownerB, ravi({ dateOfBirth: '2008-05-05', branchId: String(w.b1._id) }));
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 3);
  });

  test('without a date of birth the contact decides: the same name and phone is a duplicate, the same name with another phone is not', async () => {
    await service.createStudent(access.ownerA, ravi({ phone: '9876500001' }));
    await assert.rejects(() => service.createStudent(access.ownerA, ravi({ phone: '9876500001' })), code(409, 'DUPLICATE_STUDENT'));
    await service.createStudent(access.ownerA, ravi({ phone: '9876500002' }));
  });

  test('an archived student releases the identity: the person may be admitted again, with a NEW number', async () => {
    const first = await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' }));
    await service.changeStudentStatus(access.ownerA, first.id, { status: 'withdrawn' });
    await assert.rejects(() => service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' })), code(409, 'DUPLICATE_STUDENT'), 'a withdrawn (not archived) student still holds the identity');
    await service.archiveStudent(access.ownerA, first.id, {});
    const again = await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' }));
    assert.notEqual(again.admissionNumber, first.admissionNumber);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 2, 'the old record is still there');
  });

  test('a duplicate leaves no record, no event — and its number is a gap (numbers are unique, not gap-free)', async () => {
    const first = await service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' }));
    await assert.rejects(() => service.createStudent(access.ownerA, ravi({ dateOfBirth: '2008-05-05' })), code(409, 'DUPLICATE_STUDENT'));
    const next = await admit('ownerA');
    assert.equal(first.admissionNumber, 'STU-2026-0001');
    assert.equal(next.admissionNumber, 'STU-2026-0003', 'the duplicate attempt used 0002');
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 2);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 2);
  });
});

// ─── concurrency ──────────────────────────────────────────────────────────────
describe('concurrent admissions', () => {
  const settle = (promises) => Promise.allSettled(promises);
  const ok = (results) => results.filter((r) => r.status === 'fulfilled');
  const failures = (results) => results.filter((r) => r.status === 'rejected');

  test('thirty simultaneous admissions get thirty DIFFERENT numbers — exactly 1 to 30, no duplicate, no gap', async () => {
    await setLimit(null);
    const results = await settle(Array.from({ length: 30 }, () => admit('ownerA')));
    assert.equal(ok(results).length, 30, failures(results).map((f) => f.reason.message).join('; '));
    const numbers = ok(results).map((r) => r.value.admissionNumber).sort();
    assert.deepEqual(numbers, Array.from({ length: 30 }, (_, i) => formatAdmissionNumber(2026, i + 1)));
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 30);
  });

  test('simultaneous admissions into two institutes keep two independent sequences', async () => {
    await setLimit(null);
    const results = await settle([
      ...Array.from({ length: 10 }, () => admit('ownerA')),
      ...Array.from({ length: 10 }, () => service.createStudent(access.ownerB, person({ branchId: String(w.b1._id) }))),
    ]);
    assert.equal(ok(results).length, 20);
    const numbers = (institute) => ok(results).map((r) => r.value).filter((s) => s.branch.name.startsWith(institute)).map((s) => s.admissionNumber).sort();
    const expected = Array.from({ length: 10 }, (_, i) => formatAdmissionNumber(2026, i + 1));
    assert.deepEqual(numbers('A '), expected);
    assert.deepEqual(numbers('B '), expected);
  });

  test('twelve simultaneous admissions against a limit of five: the limit is NEVER exceeded, and every answer is a clean 201 or 403', async () => {
    await setLimit(5);
    const results = await settle(Array.from({ length: 12 }, () => admit('ownerA')));
    for (const f of failures(results)) assert.ok(f.reason.statusCode === 403 && f.reason.errorCode === 'PLAN_LIMIT_REACHED', `unexpected: ${f.reason.message}`);
    const stored = await Student.countDocuments({}).byTenant(w.A._id);
    assert.ok(stored <= 5, `${stored} students stored under a limit of 5`);
    assert.equal(stored, ok(results).length, 'every 201 is a stored record and every stored record was a 201');
    assert.equal(await usage.getUsage(w.A._id, 'students'), stored);
    // writers that backed out at the boundary may simply retry: the seats that are left can still be filled, one by one
    for (let i = stored; i < 5; i += 1) await admit('ownerA');
    assert.equal(await usage.getUsage(w.A._id, 'students'), 5);
    await assert.rejects(() => admit('ownerA'), code(403, 'PLAN_LIMIT_REACHED'));
  });

  test('ten simultaneous submissions of the SAME student: exactly one is admitted, the rest are 409 DUPLICATE_STUDENT', async () => {
    await setLimit(null);
    const same = { branchId: String(w.a1._id), firstName: 'Ravi', lastName: 'Sharma', phone: '9876543210', dateOfBirth: '2008-05-05' };
    const results = await settle(Array.from({ length: 10 }, () => service.createStudent(access.ownerA, { ...same })));
    assert.equal(ok(results).length, 1);
    for (const f of failures(results)) assert.ok(f.reason.statusCode === 409 && f.reason.errorCode === 'DUPLICATE_STUDENT', f.reason.message);
    assert.equal(await Student.countDocuments({}).byTenant(w.A._id), 1);
    assert.equal(await StudentEvent.countDocuments({}).byTenant(w.A._id), 1, 'one event for the one admission');
  });

  test('every student created in a storm is whole: one open enrollment in its own branch, a number, a duplicate key', async () => {
    await setLimit(null);
    const branches = [w.a1._id, w.a2._id, w.a3._id];
    await settle(Array.from({ length: 24 }, (_, i) => admit('ownerA', { branchId: String(branches[i % 3]) })));
    const students = await everyStudent();
    assert.equal(students.length, 24);
    assert.equal(new Set(students.map((s) => s.admissionNumber)).size, 24);
    for (const s of students) {
      assert.equal(s.enrollments.length, 1, s.admissionNumber);
      assert.equal(s.enrollments[0].endedAt, null);
      assert.equal(String(s.enrollments[0].branchId), String(s.branchId), 'the enrollment is in the student\'s own branch');
      assert.ok(s.dedupeKey && s.searchTerms.length > 0);
    }
  });
});

// ─── atomicity ────────────────────────────────────────────────────────────────
describe('a failed admission leaves nothing behind', () => {
  test('student + enrollment are one document: a refused insert cannot leave an orphan enrollment', async () => {
    const first = await service.createStudent(access.ownerA, person({ firstName: 'Ravi', lastName: 'Sharma', dateOfBirth: '2008-05-05' }));
    const before = await Promise.all([Student.countDocuments({}).byTenant(w.A._id), StudentEvent.countDocuments({}).byTenant(w.A._id)]);
    await assert.rejects(() => service.createStudent(access.ownerA, person({ firstName: 'Ravi', lastName: 'Sharma', dateOfBirth: '2008-05-05' })), code(409, 'DUPLICATE_STUDENT'));
    assert.deepEqual(await Promise.all([Student.countDocuments({}).byTenant(w.A._id), StudentEvent.countDocuments({}).byTenant(w.A._id)]), before);
    const all = await everyStudent();
    assert.deepEqual(all.map((s) => String(s._id)), [first.id]);
    assert.equal(all[0].enrollments.length, 1, 'no second enrollment appeared');
  });

  test('no other collection is touched by an admission but the student, the counter and the event', async () => {
    const snapshot = () => Promise.all([
      User.countDocuments({}), Membership.countDocuments({}).unscoped(), Branch.countDocuments({}).unscoped(), Subscription.countDocuments({}).unscoped(),
    ]);
    const before = await snapshot();
    await admit('ownerA');
    assert.deepEqual(await snapshot(), before);
  });
});
