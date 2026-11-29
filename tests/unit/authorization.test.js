// Module 06 / Sprint 03 — authorization core (pure functions, no database).
// Verifies the role → permission matrix and the deny-by-default decision logic.

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { src } = require('../helpers/server');

const { ROLES, toCanonicalRole } = src('authorization/roles');
const { PERMISSIONS, ALL_PERMISSIONS, BRANCH_PERMISSIONS, TUTOR_PERMISSIONS, BATCH_PERMISSIONS, USER_PERMISSIONS, PARENT_PORTAL_PERMISSIONS, NOTIFICATION_PERMISSIONS, QUESTION_PERMISSIONS, QUESTION_BANK_PERMISSIONS, ASSESSMENT_PERMISSIONS, ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS, EVALUATION_STAFF_PERMISSIONS, QUIZ_STAFF_PERMISSIONS, RESULT_ADMIN_PERMISSIONS, RESULT_TUTOR_PERMISSIONS, BATCH_ANALYTICS_STAFF_PERMISSIONS, FEE_OWNER_PERMISSIONS, FEE_BRANCH_ADMIN_PERMISSIONS, PAYMENT_OWNER_PERMISSIONS, PAYMENT_BRANCH_ADMIN_PERMISSIONS, roleHasPermission, permissionsForRole } = src('authorization/permissions');
const { buildAccessContext, decide, can, permissionsOn, branchScopeFilter, REASONS } = src('authorization/accessContext');

const oid = (n) => String(n).padStart(24, '0');
const INSTITUTE = oid(1);
const OTHER_INSTITUTE = oid(2);
const BRANCH_1 = oid(11);
const BRANCH_2 = oid(12);

const branch = (id, status = 'active', instituteId = INSTITUTE) => ({ _id: id, instituteId, status });

const ctx = (legacyRole, branchIds = [], extra = {}) =>
  buildAccessContext({
    user: { _id: oid(99), role: legacyRole },
    instituteId: INSTITUTE,
    memberships: branchIds.length
      ? [{ status: 'active', instituteId: INSTITUTE, role: toCanonicalRole(legacyRole), branchIds, ...extra }]
      : [],
  });

describe('role vocabulary', () => {
  test('legacy roles map to canonical roles', () => {
    assert.equal(toCanonicalRole('super_admin'), ROLES.SUPER_ADMIN);
    assert.equal(toCanonicalRole('owner'), ROLES.INSTITUTE_ADMIN);
    assert.equal(toCanonicalRole('admin'), ROLES.BRANCH_ADMIN);
    assert.equal(toCanonicalRole('teacher'), ROLES.TUTOR);
    assert.equal(toCanonicalRole('student'), ROLES.STUDENT);
    assert.equal(toCanonicalRole('parent'), ROLES.PARENT);
  });

  test('canonical roles pass through; everything else is null (deny by default)', () => {
    assert.equal(toCanonicalRole('INSTITUTE_ADMIN'), ROLES.INSTITUTE_ADMIN);
    for (const bad of ['', 'root', 'ADMIN', 'Owner', 'constructor', '__proto__', 'toString', null, undefined, 1, {}, []]) {
      assert.equal(toCanonicalRole(bad), null, `role ${String(bad)}`);
    }
  });
});

describe('role → permission matrix', () => {
  const P = PERMISSIONS;
  const expected = {
    [ROLES.SUPER_ADMIN]: [
      ...BRANCH_PERMISSIONS, P.PLAN_READ, P.PLAN_MANAGE, P.SUBSCRIPTION_READ, P.SUBSCRIPTION_MANAGE,
      P.SUBSCRIPTION_START_TRIAL, P.SUBSCRIPTION_CANCEL, P.ENTITLEMENT_READ, P.DASHBOARD_PLATFORM, P.FILE_VIEW_USAGE, // no institute / branch dashboard: the platform view is not a way to browse a tenant
      ...NOTIFICATION_PERMISSIONS,
      P.BATCH_ANALYTICS_PLATFORM,
    ],
    [ROLES.INSTITUTE_ADMIN]: [
      ...BRANCH_PERMISSIONS, P.PLAN_READ, P.SUBSCRIPTION_READ, P.SUBSCRIPTION_START_TRIAL, P.SUBSCRIPTION_CANCEL,
      P.SUBSCRIPTION_REQUEST_CHANGE, P.ENTITLEMENT_READ, P.DASHBOARD_INSTITUTE, P.DASHBOARD_BRANCH,
      // all six student permissions (docs/modules/module-09/AUTHORIZATION.md §2)
      P.STUDENT_CREATE, P.STUDENT_READ, P.STUDENT_UPDATE, P.STUDENT_MANAGE_STATUS, P.STUDENT_ARCHIVE, P.STUDENT_VIEW_SENSITIVE,
      // the full course/subject catalog (docs/modules/module-13/AUTHORIZATION.md)
      P.COURSE_CREATE, P.COURSE_READ, P.COURSE_UPDATE, P.COURSE_ARCHIVE, P.COURSE_MANAGE_SUBJECTS,
      P.SUBJECT_CREATE, P.SUBJECT_READ, P.SUBJECT_UPDATE, P.SUBJECT_ARCHIVE,
      // all six session permissions (docs/modules/module-14/AUTHORIZATION.md §2) — the institute defines its own academic calendar
      P.SESSION_CREATE, P.SESSION_READ, P.SESSION_UPDATE, P.SESSION_MANAGE_STATUS, P.SESSION_SET_CURRENT, P.SESSION_ARCHIVE,
      // all seven parent permissions (docs/modules/module-10/AUTHORIZATION.md + account link)
      P.PARENT_CREATE, P.PARENT_READ, P.PARENT_UPDATE, P.PARENT_ARCHIVE, P.PARENT_MANAGE_RELATIONSHIPS, P.PARENT_VIEW_SENSITIVE, P.PARENT_MANAGE_ACCOUNT_LINK,
      // all eight tutor permissions (docs/modules/module-11/AUTHORIZATION.md §2)
      ...TUTOR_PERMISSIONS,
      // all six batch permissions (docs/modules/module-12/AUTHORIZATION.md)
      ...BATCH_PERMISSIONS,
      // user account provisioning & management (institute-wide)
      ...USER_PERMISSIONS,
      P.TIMETABLE_CREATE, P.TIMETABLE_READ, P.TIMETABLE_UPDATE, P.TIMETABLE_DELETE,
      P.ATTENDANCE_CREATE, P.ATTENDANCE_READ, P.ATTENDANCE_UPDATE, P.ATTENDANCE_DELETE, P.ATTENDANCE_VIEW_ANALYTICS,
      P.ANNOUNCEMENT_CREATE, P.ANNOUNCEMENT_READ, P.ANNOUNCEMENT_UPDATE, P.ANNOUNCEMENT_PUBLISH, P.ANNOUNCEMENT_ARCHIVE, P.ANNOUNCEMENT_DELETE, P.ANNOUNCEMENT_VIEW_RECEIPTS,
      P.COMMUNITY_READ, P.COMMUNITY_MANAGE, P.COMMUNITY_POST, P.COMMUNITY_COMMENT, P.COMMUNITY_REACT, P.COMMUNITY_PIN, P.COMMUNITY_MODERATE, P.COMMUNITY_REPORT,
      P.FILE_UPLOAD, P.FILE_READ, P.FILE_MANAGE, P.FILE_DELETE, P.FILE_VIEW_USAGE,
      P.STUDY_MATERIAL_CREATE, P.STUDY_MATERIAL_READ, P.STUDY_MATERIAL_UPDATE, P.STUDY_MATERIAL_PUBLISH, P.STUDY_MATERIAL_ARCHIVE, P.STUDY_MATERIAL_DELETE, P.STUDY_MATERIAL_MANAGE_CATEGORIES,
      P.ASSIGNMENT_CREATE, P.ASSIGNMENT_READ, P.ASSIGNMENT_UPDATE, P.ASSIGNMENT_PUBLISH, P.ASSIGNMENT_CLOSE, P.ASSIGNMENT_ARCHIVE, P.ASSIGNMENT_DELETE, P.ASSIGNMENT_EVALUATE,
      ...NOTIFICATION_PERMISSIONS,
      ...QUESTION_PERMISSIONS,
      ...QUESTION_BANK_PERMISSIONS,
      ...ASSESSMENT_PERMISSIONS,
      ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
      ...EVALUATION_STAFF_PERMISSIONS,
      ...QUIZ_STAFF_PERMISSIONS,
      ...RESULT_ADMIN_PERMISSIONS,
      P.STUDENT_ANALYTICS_READ,
      ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
      ...FEE_OWNER_PERMISSIONS,
      ...PAYMENT_OWNER_PERMISSIONS,
    ],
    [ROLES.BRANCH_ADMIN]: [
      P.BRANCH_READ, P.BRANCH_UPDATE, P.BRANCH_MANAGE_SETTINGS, P.BRANCH_READ_MEMBERS, P.ENTITLEMENT_READ, P.DASHBOARD_BRANCH,
      // students of their granted branches — but NOT student.archive (a retention decision that stays at institute level)
      P.STUDENT_CREATE, P.STUDENT_READ, P.STUDENT_UPDATE, P.STUDENT_MANAGE_STATUS, P.STUDENT_VIEW_SENSITIVE,
      // the course/subject catalog is read-only for a branch admin (docs/modules/module-13/AUTHORIZATION.md)
      P.COURSE_READ, P.SUBJECT_READ,
      // operates within the institute's academic calendar but does not define it — read only
      P.SESSION_READ,
      // parents/guardians of students in their granted branches — but NOT parent.archive (same split as student.archive)
      P.PARENT_CREATE, P.PARENT_READ, P.PARENT_UPDATE, P.PARENT_MANAGE_RELATIONSHIPS, P.PARENT_VIEW_SENSITIVE,
      // tutors of their granted branches — but NOT tutor.archive or tutor.manage_account_link (institute level)
      P.TUTOR_CREATE, P.TUTOR_READ, P.TUTOR_UPDATE, P.TUTOR_MANAGE_STATUS, P.TUTOR_MANAGE_BRANCHES, P.TUTOR_VIEW_SENSITIVE,
      // batches of their granted branches — but NOT batch.archive, same reasoning (docs/modules/module-12/AUTHORIZATION.md)
      P.BATCH_CREATE, P.BATCH_READ, P.BATCH_UPDATE, P.BATCH_MANAGE_STUDENTS, P.BATCH_MANAGE_TUTORS,
      P.TIMETABLE_CREATE, P.TIMETABLE_READ, P.TIMETABLE_UPDATE, P.TIMETABLE_DELETE,
      P.ATTENDANCE_CREATE, P.ATTENDANCE_READ, P.ATTENDANCE_UPDATE, P.ATTENDANCE_DELETE, P.ATTENDANCE_VIEW_ANALYTICS,
      P.ANNOUNCEMENT_CREATE, P.ANNOUNCEMENT_READ, P.ANNOUNCEMENT_UPDATE, P.ANNOUNCEMENT_PUBLISH, P.ANNOUNCEMENT_ARCHIVE, P.ANNOUNCEMENT_DELETE, P.ANNOUNCEMENT_VIEW_RECEIPTS,
      P.COMMUNITY_READ, P.COMMUNITY_MANAGE, P.COMMUNITY_POST, P.COMMUNITY_COMMENT, P.COMMUNITY_REACT, P.COMMUNITY_PIN, P.COMMUNITY_MODERATE, P.COMMUNITY_REPORT,
      P.FILE_UPLOAD, P.FILE_READ, P.FILE_MANAGE, P.FILE_DELETE, P.FILE_VIEW_USAGE,
      P.STUDY_MATERIAL_CREATE, P.STUDY_MATERIAL_READ, P.STUDY_MATERIAL_UPDATE, P.STUDY_MATERIAL_PUBLISH, P.STUDY_MATERIAL_ARCHIVE, P.STUDY_MATERIAL_DELETE,
      P.ASSIGNMENT_CREATE, P.ASSIGNMENT_READ, P.ASSIGNMENT_UPDATE, P.ASSIGNMENT_PUBLISH, P.ASSIGNMENT_CLOSE, P.ASSIGNMENT_ARCHIVE, P.ASSIGNMENT_DELETE, P.ASSIGNMENT_EVALUATE,
      ...NOTIFICATION_PERMISSIONS,
      ...QUESTION_PERMISSIONS,
      ...QUESTION_BANK_PERMISSIONS,
      ...ASSESSMENT_PERMISSIONS,
      ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
      ...EVALUATION_STAFF_PERMISSIONS,
      ...QUIZ_STAFF_PERMISSIONS,
      ...RESULT_ADMIN_PERMISSIONS,
      P.STUDENT_ANALYTICS_READ,
      ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
      ...FEE_BRANCH_ADMIN_PERMISSIONS,
      ...PAYMENT_BRANCH_ADMIN_PERMISSIONS,
    ],
    [ROLES.TUTOR]: [
      P.BRANCH_READ, P.ENTITLEMENT_READ, P.TIMETABLE_READ_OWN,
      P.ATTENDANCE_CREATE, P.ATTENDANCE_READ, P.ATTENDANCE_UPDATE, P.ATTENDANCE_READ_OWN, P.ATTENDANCE_VIEW_ANALYTICS,
      P.ANNOUNCEMENT_CREATE, P.ANNOUNCEMENT_READ, P.ANNOUNCEMENT_UPDATE, P.ANNOUNCEMENT_PUBLISH, P.ANNOUNCEMENT_ARCHIVE, P.ANNOUNCEMENT_VIEW_RECEIPTS,
      P.COMMUNITY_READ, P.COMMUNITY_MANAGE, P.COMMUNITY_POST, P.COMMUNITY_COMMENT, P.COMMUNITY_REACT, P.COMMUNITY_PIN, P.COMMUNITY_MODERATE, P.COMMUNITY_REPORT,
      P.FILE_UPLOAD, P.FILE_READ, P.FILE_DELETE,
      P.STUDY_MATERIAL_CREATE, P.STUDY_MATERIAL_READ, P.STUDY_MATERIAL_UPDATE, P.STUDY_MATERIAL_PUBLISH, P.STUDY_MATERIAL_ARCHIVE, P.STUDY_MATERIAL_DELETE,
      P.ASSIGNMENT_CREATE, P.ASSIGNMENT_READ, P.ASSIGNMENT_UPDATE, P.ASSIGNMENT_PUBLISH, P.ASSIGNMENT_CLOSE, P.ASSIGNMENT_ARCHIVE, P.ASSIGNMENT_DELETE, P.ASSIGNMENT_EVALUATE,
      ...NOTIFICATION_PERMISSIONS,
      ...QUESTION_PERMISSIONS,
      ...QUESTION_BANK_PERMISSIONS,
      ...ASSESSMENT_PERMISSIONS,
      ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
      ...EVALUATION_STAFF_PERMISSIONS,
      ...QUIZ_STAFF_PERMISSIONS,
      ...RESULT_TUTOR_PERMISSIONS,
      P.STUDENT_ANALYTICS_READ,
      ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
    ],
    [ROLES.STUDENT]: [
      P.BRANCH_READ, P.ENTITLEMENT_READ, P.TIMETABLE_READ_OWN, P.ATTENDANCE_READ_OWN, P.ANNOUNCEMENT_READ,
      P.COMMUNITY_READ, P.COMMUNITY_POST, P.COMMUNITY_COMMENT, P.COMMUNITY_REACT, P.COMMUNITY_REPORT,
      P.FILE_UPLOAD, P.FILE_READ, P.FILE_DELETE,
      P.STUDY_MATERIAL_READ,
      P.ASSIGNMENT_READ, P.ASSIGNMENT_SUBMIT,
      P.ASSESSMENT_READ,
      P.ASSESSMENT_ATTEMPT_START, P.ASSESSMENT_ATTEMPT_READ_OWN, P.ASSESSMENT_ATTEMPT_SAVE, P.ASSESSMENT_ATTEMPT_SUBMIT,
      P.EVALUATION_READ_OWN,
      P.QUIZ_READ, P.QUIZ_ATTEMPT, P.QUIZ_CREATE_PRACTICE,
      P.RESULT_READ_OWN,
      P.STUDENT_ANALYTICS_READ_OWN,
      P.FEE_READ_OWN,
      P.PAYMENT_READ_OWN,
      P.NOTIFICATION_READ, P.NOTIFICATION_MANAGE,
    ],
    [ROLES.PARENT]: [
      P.BRANCH_READ, P.ENTITLEMENT_READ, ...PARENT_PORTAL_PERMISSIONS, P.TIMETABLE_READ_OWN, P.ATTENDANCE_READ_OWN, P.ANNOUNCEMENT_READ,
      P.COMMUNITY_READ_CHILD_FEED,
      P.FILE_READ,
      P.STUDY_MATERIAL_READ,
      P.ASSIGNMENT_READ,
      P.ASSESSMENT_READ,
      P.ASSESSMENT_ATTEMPT_READ_OWN,
      P.EVALUATION_READ_OWN,
      P.QUIZ_READ,
      P.RESULT_READ_OWN,
      P.STUDENT_ANALYTICS_READ_OWN,
      P.FEE_READ_OWN,
      P.PAYMENT_READ_OWN,
      P.NOTIFICATION_READ, P.NOTIFICATION_MANAGE,
    ],
  };

  for (const [role, granted] of Object.entries(expected)) {
    test(`${role} holds exactly its documented permissions`, () => {
      assert.deepEqual([...permissionsForRole(role)].sort(), [...granted].sort());
      for (const p of ALL_PERMISSIONS) {
        assert.equal(roleHasPermission(role, p), granted.includes(p), `${role} ${p}`);
      }
    });
  }

  test('there is no branch.delete permission (branches are archived, never deleted)', () => {
    assert.ok(!ALL_PERMISSIONS.includes('branch.delete'));
    assert.ok(!ALL_PERMISSIONS.includes('plan.delete'));
  });

  test('students: only enforced permissions exist — nothing deletes, uploads or exports (those features do not exist)', () => {
    const student = ALL_PERMISSIONS.filter((p) => p.startsWith('student.')).sort();
    assert.deepEqual(student, ['student.archive', 'student.create', 'student.manage_status', 'student.read', 'student.update', 'student.view_sensitive_fields']);
    for (const absent of ['student.delete', 'student.manage_documents', 'student.export']) assert.ok(!ALL_PERMISSIONS.includes(absent), absent);
  });

  test('students: the platform administrator, tutors, students and parents hold NO student permission', () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('student.')), [], role);
    }
  });

  test('batches: only enforced permissions exist — there is no batch.delete (a batch is archived, never removed)', () => {
    const batch = ALL_PERMISSIONS.filter((p) => p.startsWith('batch.')).sort();
    assert.deepEqual(batch, ['batch.archive', 'batch.create', 'batch.manage_students', 'batch.manage_tutors', 'batch.read', 'batch.update']);
    assert.ok(!ALL_PERMISSIONS.includes('batch.delete'));
  });

  test('batches: the platform administrator, tutors, students and parents hold NO batch permission', () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('batch.')), [], role);
    }
  });

  test('sessions: only enforced permissions exist — there is no session.delete (archived, never deleted)', () => {
    const session = ALL_PERMISSIONS.filter((p) => p.startsWith('session.')).sort();
    assert.deepEqual(session, ['session.archive', 'session.create', 'session.manage_status', 'session.read', 'session.set_current', 'session.update']);
    assert.ok(!ALL_PERMISSIONS.includes('session.delete'));
  });

  test('sessions: the platform administrator, tutors, students and parents hold NO session permission (tenant-owned configuration)', () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('session.')), [], role);
    }
  });

  test('parents: only enforced permissions exist — nothing deletes or exports (those features do not exist)', () => {
    const parent = ALL_PERMISSIONS.filter((p) => p.startsWith('parent.')).sort();
    assert.deepEqual(parent, [
      'parent.archive', 'parent.create', 'parent.manage_account_link', 'parent.manage_relationships', 'parent.read', 'parent.update', 'parent.view_sensitive_fields',
    ]);
    for (const absent of ['parent.delete', 'parent.export']) assert.ok(!ALL_PERMISSIONS.includes(absent), absent);
  });

  test('parent.archive and parent.manage_account_link stay institute-level: BRANCH_ADMIN holds neither', () => {
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, P.PARENT_ARCHIVE), false);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, P.PARENT_MANAGE_ACCOUNT_LINK), false);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, P.PARENT_ARCHIVE), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, P.PARENT_MANAGE_ACCOUNT_LINK), true);
  });

  test('users: only enforced permissions exist and stay institute-admin level', () => {
    const user = ALL_PERMISSIONS.filter((p) => p.startsWith('user.')).sort();
    assert.deepEqual(user, ['user.create', 'user.manage_status', 'user.read', 'user.update']);
    assert.ok(!ALL_PERMISSIONS.includes('user.delete'));
    for (const role of [ROLES.SUPER_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('user.')), [], role);
    }
    for (const p of user) {
      assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, p), true, p);
    }
  });

  test('parents: the platform administrator, tutors, students and parents (the role) hold NO admin parent permission', () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('parent.')), [], role);
    }
  });

  test('parent_portal: only PARENT role holds parent portal self-service permissions', () => {
    const portal = ALL_PERMISSIONS.filter((p) => p.startsWith('parent_portal.')).sort();
    assert.deepEqual(portal, ['parent_portal.read', 'parent_portal.update_profile']);
    for (const role of [ROLES.SUPER_ADMIN, ROLES.INSTITUTE_ADMIN, ROLES.BRANCH_ADMIN, ROLES.TUTOR, ROLES.STUDENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('parent_portal.')), [], role);
    }
  });

  test('tutors: only enforced permissions exist — nothing deletes, uploads or exports (those features do not exist)', () => {
    const tutor = ALL_PERMISSIONS.filter((p) => p.startsWith('tutor.')).sort();
    assert.deepEqual(tutor, [
      'tutor.archive', 'tutor.create', 'tutor.manage_account_link', 'tutor.manage_branches',
      'tutor.manage_status', 'tutor.read', 'tutor.update', 'tutor.view_sensitive_fields',
    ]);
    for (const absent of ['tutor.delete', 'tutor.manage_documents', 'tutor.export']) assert.ok(!ALL_PERMISSIONS.includes(absent), absent);
  });

  test('tutors: the platform administrator, the TUTOR login role itself, students and parents hold NO tutor permission', () => {
    for (const role of [ROLES.SUPER_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) {
      assert.deepEqual(permissionsForRole(role).filter((p) => p.startsWith('tutor.')), [], role);
    }
  });

  test('tutor.archive and tutor.manage_account_link stay institute-level: BRANCH_ADMIN holds neither', () => {
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, P.TUTOR_ARCHIVE), false);
    assert.equal(roleHasPermission(ROLES.BRANCH_ADMIN, P.TUTOR_MANAGE_ACCOUNT_LINK), false);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, P.TUTOR_ARCHIVE), true);
    assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, P.TUTOR_MANAGE_ACCOUNT_LINK), true);
  });
  test('unknown roles hold nothing', () => {
    for (const bad of [null, undefined, 'admin', 'constructor', '__proto__', '']) {
      assert.deepEqual(permissionsForRole(bad), []);
      assert.equal(roleHasPermission(bad, PERMISSIONS.BRANCH_READ), false);
    }
  });
});

describe('access context', () => {
  test('institute-wide roles need no branch grants', () => {
    assert.equal(ctx('owner').isInstituteWide, true);
    assert.equal(ctx('super_admin').isInstituteWide, true);
    assert.equal(ctx('super_admin').isPlatformAdmin, true);
    assert.equal(ctx('owner').isPlatformAdmin, false);
  });

  test('a branch admin without a membership has no branches at all', () => {
    const a = ctx('admin');
    assert.equal(a.branchGrants.size, 0);
    assert.equal(can(a, PERMISSIONS.BRANCH_READ, branch(BRANCH_1)), false);
    assert.deepEqual(branchScopeFilter(a), { _id: { $in: [] } });
  });

  test('grants come only from ACTIVE memberships of this institute with the user’s own role', () => {
    const user = { _id: oid(99), role: 'admin' };
    const build = (m) => buildAccessContext({ user, instituteId: INSTITUTE, memberships: [m] });
    const base = { status: 'active', instituteId: INSTITUTE, role: 'BRANCH_ADMIN', branchIds: [BRANCH_1] };

    assert.equal(build(base).branchGrants.has(BRANCH_1), true);
    assert.equal(build({ ...base, status: 'suspended' }).branchGrants.size, 0);
    assert.equal(build({ ...base, status: 'pending' }).branchGrants.size, 0);
    assert.equal(build({ ...base, instituteId: OTHER_INSTITUTE }).branchGrants.size, 0);
    // a tampered membership claiming a higher role than the user has grants nothing
    assert.equal(build({ ...base, role: 'INSTITUTE_ADMIN' }).branchGrants.size, 0);
    assert.equal(build({ ...base, role: 'TUTOR' }).branchGrants.size, 0);
    // corrupt ids are ignored rather than crashing queries later
    assert.equal(build({ ...base, branchIds: ['not-an-id', BRANCH_1] }).branchGrants.size, 1);
  });

  test('the context is immutable', () => {
    const a = ctx('admin', [BRANCH_1]);
    assert.throws(() => {
      'use strict';
      a.role = 'SUPER_ADMIN';
    }, TypeError);
    assert.equal(a.role, ROLES.BRANCH_ADMIN);
  });

  test('a missing / role-less caller is denied everything', () => {
    for (const a of [null, undefined, {}, { role: null }, ctx('nonsense')]) {
      for (const p of ALL_PERMISSIONS) assert.equal(can(a, p, branch(BRANCH_1)), false);
    }
  });
});

describe('decide()', () => {
  test('institute admin: everything inside own institute, nothing in another', () => {
    const a = ctx('owner');
    for (const p of BRANCH_PERMISSIONS) assert.equal(can(a, p, branch(BRANCH_1)), true, p);
    for (const p of BRANCH_PERMISSIONS) {
      const d = decide(a, p, branch(BRANCH_1, 'active', OTHER_INSTITUTE));
      assert.equal(d.allowed, false, p);
      assert.equal(d.reason, REASONS.OUT_OF_SCOPE);
    }
  });

  test('super admin is bound to the institute it is acting on, like everyone else', () => {
    const a = ctx('super_admin');
    assert.equal(can(a, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1)), true);
    assert.equal(can(a, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1, 'active', OTHER_INSTITUTE)), false);
  });

  test('branch admin: only own branch, only permitted actions', () => {
    const a = ctx('admin', [BRANCH_1]);
    assert.equal(can(a, PERMISSIONS.BRANCH_READ, branch(BRANCH_1)), true);
    assert.equal(can(a, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1)), true);
    assert.equal(can(a, PERMISSIONS.BRANCH_MANAGE_SETTINGS, branch(BRANCH_1)), true);
    assert.equal(can(a, PERMISSIONS.BRANCH_READ_MEMBERS, branch(BRANCH_1)), true);

    for (const p of [PERMISSIONS.BRANCH_CREATE, PERMISSIONS.BRANCH_ACTIVATE, PERMISSIONS.BRANCH_SUSPEND,
      PERMISSIONS.BRANCH_ARCHIVE, PERMISSIONS.BRANCH_MANAGE_MEMBERS]) {
      assert.equal(decide(a, p, branch(BRANCH_1)).reason, REASONS.NO_PERMISSION, p);
    }
    // another branch of the SAME institute
    for (const p of ALL_PERMISSIONS) {
      assert.equal(can(a, p, branch(BRANCH_2)), false, `other branch ${p}`);
    }
  });

  test('tutor / student / parent can read their own branch and nothing else', () => {
    for (const legacy of ['teacher', 'student', 'parent']) {
      const a = ctx(legacy, [BRANCH_1]);
      assert.deepEqual(permissionsOn(a, branch(BRANCH_1)), [PERMISSIONS.BRANCH_READ], legacy);
      assert.deepEqual(permissionsOn(a, branch(BRANCH_2)), [], legacy);
    }
  });

  test('status gate: suspended → only institute-wide roles may write; archived → nobody', () => {
    const owner = ctx('owner');
    const admin = ctx('admin', [BRANCH_1]);
    const write = [PERMISSIONS.BRANCH_UPDATE, PERMISSIONS.BRANCH_MANAGE_SETTINGS, PERMISSIONS.BRANCH_MANAGE_MEMBERS];

    for (const p of write) {
      assert.equal(can(owner, p, branch(BRANCH_1, 'suspended')), true, `owner suspended ${p}`);
      assert.equal(can(owner, p, branch(BRANCH_1, 'archived')), false, `owner archived ${p}`);
    }
    assert.equal(decide(admin, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1, 'suspended')).reason, REASONS.BRANCH_SUSPENDED);
    assert.equal(decide(admin, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1, 'archived')).reason, REASONS.BRANCH_ARCHIVED);
    // reads stay available in every status
    for (const status of ['active', 'suspended', 'archived']) {
      assert.equal(can(admin, PERMISSIONS.BRANCH_READ, branch(BRANCH_1, status)), true, status);
    }
    // an unknown status is treated as read-only
    assert.equal(can(owner, PERMISSIONS.BRANCH_UPDATE, branch(BRANCH_1, 'weird')), false);
  });

  test('lifecycle permissions are not blocked by the status gate (transition rules live in the lifecycle module)', () => {
    const owner = ctx('owner');
    for (const status of ['active', 'suspended', 'archived']) {
      for (const p of [PERMISSIONS.BRANCH_ACTIVATE, PERMISSIONS.BRANCH_SUSPEND, PERMISSIONS.BRANCH_ARCHIVE]) {
        assert.equal(can(owner, p, branch(BRANCH_1, status)), true, `${p} on ${status}`);
      }
    }
  });
});

describe('branchScopeFilter()', () => {
  test('institute-wide roles: no extra restriction; others: only granted branches', () => {
    assert.deepEqual(branchScopeFilter(ctx('owner')), {});
    assert.deepEqual(branchScopeFilter(ctx('admin', [BRANCH_1, BRANCH_2])), { _id: { $in: [BRANCH_1, BRANCH_2] } });
  });
});

describe('SaaS permissions (Module 07)', () => {
  const P = PERMISSIONS;

  test('platform-only permissions are held by SUPER_ADMIN alone', () => {
    for (const p of [P.PLAN_MANAGE, P.SUBSCRIPTION_MANAGE]) {
      for (const role of Object.values(ROLES)) {
        assert.equal(roleHasPermission(role, p), role === ROLES.SUPER_ADMIN, `${role} ${p}`);
      }
    }
  });

  test('billing-level reads are for institute admins and the platform only; entitlements are visible to every role', () => {
    for (const role of Object.values(ROLES)) {
      const billing = role === ROLES.SUPER_ADMIN || role === ROLES.INSTITUTE_ADMIN;
      assert.equal(roleHasPermission(role, P.SUBSCRIPTION_READ), billing, role);
      assert.equal(roleHasPermission(role, P.PLAN_READ), billing, role);
      assert.equal(roleHasPermission(role, P.ENTITLEMENT_READ), true, role);
    }
  });

  test('self-service subscription actions belong to institute admins; branch admins and below have none', () => {
    for (const p of [P.SUBSCRIPTION_START_TRIAL, P.SUBSCRIPTION_CANCEL, P.SUBSCRIPTION_REQUEST_CHANGE]) {
      assert.equal(roleHasPermission(ROLES.INSTITUTE_ADMIN, p), true, p);
      for (const role of [ROLES.BRANCH_ADMIN, ROLES.TUTOR, ROLES.STUDENT, ROLES.PARENT]) assert.equal(roleHasPermission(role, p), false, `${role} ${p}`);
    }
  });

  test('non-branch permissions never appear in a branch’s per-branch permission list', () => {
    const owner = ctx('owner');
    const listed = permissionsOn(owner, branch(BRANCH_1));
    assert.ok(listed.every((p) => p.startsWith('branch.')), listed.join(','));
    assert.ok(!listed.includes(P.PLAN_MANAGE));
  });
});
