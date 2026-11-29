// Module 06 / Sprint 08 — branch context and switching.
// The selected branch is a hint: the server must never treat it as proof of access.

const { test, before, after, beforeEach, describe } = require('node:test');
const assert = require('node:assert/strict');
const db = require('../helpers/db');
const api = require('../helpers/api');
const { build } = require('../helpers/world');
const { Branch, Membership } = require('../helpers/factories');

let http;
let w;

before(async () => {
  await db.connect();
  await db.syncIndexes(Branch, Membership);
  http = await api.start();
});
after(async () => {
  await http.stop();
  await db.disconnect();
});
beforeEach(async () => {
  await db.clear();
  w = await build({ subscriptions: true });
});

const context = (as, cookies) => http.get('/api/branches/context', { as, cookies });
const select = (as, branchId, extra) => http.post('/api/branches/active', { as, body: { branchId }, ...extra });
const branchIds = (res) => res.body.data.branches.map((b) => b.id);
const COOKIE = 'diksha_branch';
const setCookieOf = (res) => (res.headers.getSetCookie ? res.headers.getSetCookie() : []).find((c) => c.startsWith(`${COOKIE}=`));
const asHint = (branch) => ({ [COOKIE]: String(branch._id) });

describe('GET /api/branches/context', () => {
  test('institute admin: every branch, role-level permissions, no current branch by default', async () => {
    const res = await context(w.ownerA);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const d = res.body.data;
    assert.equal(d.role, 'INSTITUTE_ADMIN');
    assert.deepEqual(branchIds(res).sort(), [w.a1, w.a2, w.a3].map((b) => String(b._id)).sort());
    assert.equal(d.branches[0].id, String(w.a1._id)); // head office first
    assert.ok(d.permissions.includes('branch.create'));
    assert.equal(d.institute.name, 'Institute A');
    assert.equal(d.activeBranchId, null);
  });

  test('branch-scoped roles see only their branches and default to the first operational one', async () => {
    const admin = await context(w.adminA1);
    assert.deepEqual(branchIds(admin), [String(w.a1._id)]);
    assert.equal(admin.body.data.activeBranchId, String(w.a1._id));
    assert.deepEqual(admin.body.data.permissions.sort(), [
      'announcement.archive', 'announcement.create', 'announcement.delete', 'announcement.publish', 'announcement.read', 'announcement.update', 'announcement.view_receipts',
      'assessment.archive', 'assessment.close', 'assessment.create', 'assessment.publish', 'assessment.read', 'assessment.update',
      'assessment_attempt.manage', 'assessment_attempt.read',
      'assignment.archive', 'assignment.close', 'assignment.create', 'assignment.delete', 'assignment.evaluate', 'assignment.publish', 'assignment.read', 'assignment.update',
      'attendance.create', 'attendance.delete', 'attendance.read', 'attendance.update', 'attendance.view_analytics',
      'batch.create', 'batch.manage_students', 'batch.manage_tutors', 'batch.read', 'batch.update',
      'batch_analytics.export', 'batch_analytics.read',
      'branch.manage_settings', 'branch.read', 'branch.read_members', 'branch.update',
      'community.comment', 'community.manage', 'community.moderate', 'community.pin', 'community.post', 'community.react', 'community.read', 'community.report',
      'course.read', 'dashboard.branch', 'entitlement.read',
      'evaluation.finalize', 'evaluation.grade', 'evaluation.re_evaluate', 'evaluation.read',
      'fee.assign', 'fee.concession_request', 'fee.late_fee_manage', 'fee.manage_installments', 'fee.read',
      'fee_structure.manage', 'fee_structure.read',
      'file.delete', 'file.manage', 'file.read', 'file.upload', 'file.view_usage',
      'notification.manage', 'notification.read', 'notification.send',
      'parent.create', 'parent.manage_relationships', 'parent.read', 'parent.update', 'parent.view_sensitive_fields',
      'payment.correct_request', 'payment.export', 'payment.read', 'payment.reconcile', 'payment.record', 'payment.refund_request', 'payment.verify',
      'question.archive', 'question.create', 'question.export', 'question.import', 'question.read', 'question.update',
      'question_bank.archive', 'question_bank.create', 'question_bank.manage_items', 'question_bank.read', 'question_bank.update',
      'quiz.archive', 'quiz.create', 'quiz.publish', 'quiz.read', 'quiz.update',
      'result.archive', 'result.correct', 'result.create', 'result.export', 'result.finalize', 'result.publish', 'result.read',
      'session.read',
      'student.create', 'student.manage_status', 'student.read', 'student.update', 'student.view_sensitive_fields',
      'student_analytics.read',
      'study_material.archive', 'study_material.create', 'study_material.delete', 'study_material.publish', 'study_material.read', 'study_material.update',
      'subject.read',
      'timetable.create', 'timetable.delete', 'timetable.read', 'timetable.update',
      'tutor.create', 'tutor.manage_branches', 'tutor.manage_status', 'tutor.read', 'tutor.update', 'tutor.view_sensitive_fields',
    ]);

    const tutor = await context(w.tutorA1);
    assert.deepEqual(tutor.body.data.permissions.sort(), [
      'announcement.archive', 'announcement.create', 'announcement.publish', 'announcement.read', 'announcement.update', 'announcement.view_receipts',
      'assessment.archive', 'assessment.close', 'assessment.create', 'assessment.publish', 'assessment.read', 'assessment.update',
      'assessment_attempt.manage', 'assessment_attempt.read',
      'assignment.archive', 'assignment.close', 'assignment.create', 'assignment.delete', 'assignment.evaluate', 'assignment.publish', 'assignment.read', 'assignment.update',
      'attendance.create', 'attendance.read', 'attendance.read_own', 'attendance.update', 'attendance.view_analytics',
      'batch_analytics.export', 'batch_analytics.read',
      'branch.read',
      'community.comment', 'community.manage', 'community.moderate', 'community.pin', 'community.post', 'community.react', 'community.read', 'community.report',
      'entitlement.read',
      'evaluation.finalize', 'evaluation.grade', 'evaluation.re_evaluate', 'evaluation.read',
      'file.delete', 'file.read', 'file.upload',
      'notification.manage', 'notification.read', 'notification.send',
      'question.archive', 'question.create', 'question.export', 'question.import', 'question.read', 'question.update',
      'question_bank.archive', 'question_bank.create', 'question_bank.manage_items', 'question_bank.read', 'question_bank.update',
      'quiz.archive', 'quiz.create', 'quiz.publish', 'quiz.read', 'quiz.update',
      'result.correct', 'result.create', 'result.export', 'result.finalize', 'result.read',
      'student_analytics.read',
      'study_material.archive', 'study_material.create', 'study_material.delete', 'study_material.publish', 'study_material.read', 'study_material.update',
      'timetable.read_own',
    ]);

    const none = await context(w.adminNoBranch);
    assert.deepEqual(branchIds(none), []);
    assert.equal(none.body.data.activeBranchId, null);
  });

  test('never includes another institute’s branches', async () => {
    for (const user of [w.ownerA, w.adminA1, w.tutorA1]) {
      const ids = branchIds(await context(user));
      assert.ok(!ids.includes(String(w.b1._id)) && !ids.includes(String(w.b2._id)), user.role);
    }
  });

  test('requires authentication', async () => {
    assert.equal((await context(null)).status, 401);
  });
});

describe('POST /api/branches/active', () => {
  test('selecting an accessible branch sets an httpOnly cookie and the context reflects it', async () => {
    const res = await select(w.ownerA, String(w.a2._id));
    assert.equal(res.status, 200);
    assert.equal(res.body.data.activeBranchId, String(w.a2._id));
    const cookie = setCookieOf(res);
    assert.ok(cookie, 'a cookie must be set');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//);

    const ctx = await context(w.ownerA, asHint(w.a2));
    assert.equal(ctx.body.data.activeBranchId, String(w.a2._id));
  });

  test('a user with several branches can switch between them', async () => {
    await Membership.updateOne({ userId: w.tutorA1._id }, { $addToSet: { branchIds: w.a2._id } }).unscoped();
    const ctx = await context(w.tutorA1);
    assert.equal(ctx.body.data.branches.length, 2);
    assert.equal(ctx.body.data.activeBranchId, String(w.a1._id)); // head office first
    assert.equal((await select(w.tutorA1, String(w.a2._id))).status, 200);
    assert.equal((await context(w.tutorA1, asHint(w.a2))).body.data.activeBranchId, String(w.a2._id));
  });

  test('null clears the selection', async () => {
    const res = await select(w.ownerA, null);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.activeBranchId, null);
    const cookie = setCookieOf(res);
    assert.ok(cookie && /Expires=Thu, 01 Jan 1970/i.test(cookie));
  });

  test('branches outside the caller’s scope cannot be selected: 404 and no cookie', async () => {
    const attempts = [
      select(w.ownerA, String(w.b1._id)),        // other institute
      select(w.adminA1, String(w.a2._id)),       // same institute, not granted
      select(w.tutorA1, String(w.a3._id)),
      select(w.adminNoBranch, String(w.a1._id)),
      select(w.ownerA, '64b64b64b64b64b64b64b64b'),
    ];
    for (const res of await Promise.all(attempts)) {
      assert.equal(res.status, 404);
      assert.equal(setCookieOf(res), undefined);
    }
  });

  test('non-admins cannot select a branch that is not operational; institute admins can', async () => {
    await Branch.updateOne({ _id: w.a1._id }, { $set: { status: 'suspended' } }).unscoped();
    const blocked = await select(w.adminA1, String(w.a1._id));
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'BRANCH_NOT_OPERATIONAL');
    assert.equal((await select(w.ownerA, String(w.a1._id))).status, 200);
  });

  test('malformed bodies are 400', async () => {
    for (const body of [{}, { branchId: 'nope' }, { branchId: 5 }, { branchId: { $ne: null } }, { branchId: String(w.a1._id), instituteId: String(w.B._id) }]) {
      const res = await http.post('/api/branches/active', { as: w.ownerA, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await http.post('/api/branches/active', { body: { branchId: null } })).status, 401);
  });
});

describe('the cookie is a hint, not a credential', () => {
  test('a forged cookie naming another institute’s branch is ignored', async () => {
    const ctx = await context(w.ownerA, asHint(w.b1));
    assert.equal(ctx.status, 200);
    assert.equal(ctx.body.data.activeBranchId, null);
    assert.ok(!branchIds(ctx).includes(String(w.b1._id)));
    const admin = await context(w.adminA1, asHint(w.b1));
    assert.equal(admin.body.data.activeBranchId, String(w.a1._id)); // falls back to a legitimate default
  });

  test('a cookie naming a branch the user was never granted is ignored', async () => {
    const ctx = await context(w.adminA1, asHint(w.a2));
    assert.equal(ctx.body.data.activeBranchId, String(w.a1._id));
  });

  test('access revoked after selecting: the stale cookie stops working immediately', async () => {
    await Membership.updateOne({ userId: w.tutorA1._id }, { $addToSet: { branchIds: w.a2._id } }).unscoped();
    assert.equal((await context(w.tutorA1, asHint(w.a2))).body.data.activeBranchId, String(w.a2._id));
    await Membership.updateOne({ userId: w.tutorA1._id }, { $pull: { branchIds: w.a2._id } }).unscoped();
    assert.equal((await context(w.tutorA1, asHint(w.a2))).body.data.activeBranchId, String(w.a1._id));
  });

  test('a branch that stopped being operational is dropped for non-admins', async () => {
    await Membership.updateOne({ userId: w.tutorA1._id }, { $addToSet: { branchIds: w.a2._id } }).unscoped();
    await Branch.updateOne({ _id: w.a2._id }, { $set: { status: 'archived' } }).unscoped();
    assert.equal((await context(w.tutorA1, asHint(w.a2))).body.data.activeBranchId, String(w.a1._id));
    // institute admins may keep an archived branch selected (they manage it)
    assert.equal((await context(w.ownerA, asHint(w.a2))).body.data.activeBranchId, String(w.a2._id));
  });

  test('garbage cookie values never break the request', async () => {
    for (const value of ['nope', '', 'x'.repeat(5000), '%7B%22%24ne%22%3Anull%7D', '..%2F..', '64b64b64b64b64b64b64b64b']) {
      const res = await context(w.ownerA, { [COOKIE]: value });
      assert.equal(res.status, 200, value.slice(0, 20));
      assert.equal(res.body.data.activeBranchId, null);
    }
  });

  test('the cookie grants no access by itself: other endpoints ignore it entirely', async () => {
    const res = await http.get(`/api/branches/${w.b1._id}`, { as: w.ownerA, cookies: asHint(w.b1) });
    assert.equal(res.status, 404);
    const patch = await http.patch(`/api/branches/${w.a2._id}`, { as: w.adminA1, body: { name: 'pwned' }, cookies: asHint(w.a2) });
    assert.equal(patch.status, 404);
    assert.equal((await Branch.findById(w.a2._id).byTenant(w.A._id)).name, 'A North');
  });
});
