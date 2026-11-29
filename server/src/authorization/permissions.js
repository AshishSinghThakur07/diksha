// server/src/authorization/permissions.js
// Permission catalogue and role → permission matrix.
//
// Naming: resource.action. Only permissions that are actually enforced exist.
// `branch.delete` / `plan.delete` are deliberately absent: branches are archived, plans are never deleted.
//
// Permissions are grouped by DOMAIN and granted explicitly per role. There is intentionally no "every permission"
// role: adding a platform-level permission (plan.manage) must never leak to institute administrators.
//
// Permission ≠ entitlement. `branch.create` says WHO may create a branch; the `branches.max` entitlement says whether
// the institute's plan still has room. Both must pass (see subscription/gating.js).

const { ROLES } = require('./roles');

const BRANCH = Object.freeze({
  BRANCH_CREATE:          'branch.create',
  BRANCH_READ:            'branch.read',
  BRANCH_UPDATE:          'branch.update',
  BRANCH_MANAGE_SETTINGS: 'branch.manage_settings',
  BRANCH_ACTIVATE:        'branch.activate',
  BRANCH_SUSPEND:         'branch.suspend',
  BRANCH_ARCHIVE:         'branch.archive',
  BRANCH_READ_MEMBERS:    'branch.read_members',
  BRANCH_MANAGE_MEMBERS:  'branch.manage_members',
});

const SAAS = Object.freeze({
  PLAN_READ:                   'plan.read',                    // see the plans on offer (active ones; platform admins see all)
  PLAN_MANAGE:                 'plan.manage',                  // create / edit / activate / archive plans — PLATFORM ONLY
  SUBSCRIPTION_READ:           'subscription.read',            // billing-level view of the institute's subscription
  SUBSCRIPTION_MANAGE:         'subscription.manage',          // paid/administrative transitions — PLATFORM ONLY
  SUBSCRIPTION_START_TRIAL:    'subscription.start_trial',
  SUBSCRIPTION_CANCEL:         'subscription.cancel',          // cancel at period end / revoke a scheduled cancellation
  SUBSCRIPTION_REQUEST_CHANGE: 'subscription.request_change', // ask for a plan change (recorded, not applied)
  ENTITLEMENT_READ:            'entitlement.read',             // effective entitlements + usage (no billing data) — every role
});

// Dashboards (Module 08). Read-only; each dashboard has its own permission so that holding one never implies another.
// SUPER_ADMIN deliberately has no institute / branch dashboard: the platform view must not be a way to browse a tenant.
const DASHBOARD = Object.freeze({
  DASHBOARD_PLATFORM:  'dashboard.platform',  // aggregates across the platform — PLATFORM ONLY
  DASHBOARD_INSTITUTE: 'dashboard.institute', // the caller's own institute
  DASHBOARD_BRANCH:    'dashboard.branch',    // a branch inside the caller's scope
});

// Students (Module 09). Only permissions that are enforced exist: there is no student.delete (nothing is ever deleted), no
// student.manage_documents (documents are not implemented) and no student.export (no export). SUPER_ADMIN holds NONE of them: student records are
// personal data about minors owned by the institute, and the platform view must not be a way to browse them. Tutors, students and parents get
// nothing automatically (tutor access will be assignment-scoped; a parent needs a verified guardian relationship).
const STUDENT = Object.freeze({
  STUDENT_CREATE:         'student.create',                 // admit a student into a branch
  STUDENT_READ:           'student.read',                   // list and open students
  STUDENT_UPDATE:         'student.update',                 // edit profile fields (never status, branch or admission number)
  STUDENT_MANAGE_STATUS:  'student.manage_status',          // change status, including reinstating
  STUDENT_ARCHIVE:        'student.archive',                // archive a completed / withdrawn student — institute level
  STUDENT_VIEW_SENSITIVE: 'student.view_sensitive_fields',  // date of birth, gender, phone, e-mail, address
});

// Courses & Subjects (Module 13). A reusable catalog owned by the institute
const COURSE = Object.freeze({
  COURSE_CREATE:          'course.create',
  COURSE_READ:            'course.read',
  COURSE_UPDATE:          'course.update',
  COURSE_ARCHIVE:         'course.archive',
  COURSE_MANAGE_SUBJECTS: 'course.manage_subjects', // attach/detach/reorder subjects on a course
});

const SUBJECT = Object.freeze({
  SUBJECT_CREATE:  'subject.create',
  SUBJECT_READ:    'subject.read',
  SUBJECT_UPDATE:  'subject.update',
  SUBJECT_ARCHIVE: 'subject.archive',
});

// Academic Sessions (Module 14). Institute-owned configuration data
const SESSION = Object.freeze({
  SESSION_CREATE:         'session.create',          // create a new academic session
  SESSION_READ:           'session.read',            // list and open sessions
  SESSION_UPDATE:         'session.update',          // edit name / description / dates (not status, code or current)
  SESSION_MANAGE_STATUS:  'session.manage_status',   // move a session through upcoming → active → completed
  SESSION_SET_CURRENT:    'session.set_current',     // switch which session is "current" for the institute
  SESSION_ARCHIVE:        'session.archive',         // retire a session — institute level
});

// Parents / guardians (Module 10 + Prerequisite Repair)
const PARENT = Object.freeze({
  PARENT_CREATE:               'parent.create',
  PARENT_READ:                 'parent.read',
  PARENT_UPDATE:               'parent.update',
  PARENT_ARCHIVE:              'parent.archive',               // institute level, same split as student.archive
  PARENT_MANAGE_RELATIONSHIPS: 'parent.manage_relationships',   // link / update / unlink a student–guardian relationship
  PARENT_VIEW_SENSITIVE:       'parent.view_sensitive_fields',  // phone, alternate phone, e-mail
  PARENT_MANAGE_ACCOUNT_LINK:  'parent.manage_account_link',    // link / unlink a parent record to a PARENT-role login account — institute level
});

// Tutors (Module 11). Only permissions that are enforced exist: there is no tutor.delete (nothing is ever deleted), no
// tutor.manage_documents (documents are not implemented) and no tutor.export (no export). SUPER_ADMIN holds NONE of them, for the same reason
// Module 09 gave students none: tutor records are the institute's own staff data, and the platform view must not be a way to browse them.
const TUTOR = Object.freeze({
  TUTOR_CREATE:              'tutor.create',                  // create a tutor record in the institute
  TUTOR_READ:                'tutor.read',                    // list and open tutor records
  TUTOR_UPDATE:              'tutor.update',                  // edit profile / professional / employment fields (never status or tutorCode)
  TUTOR_MANAGE_STATUS:       'tutor.manage_status',            // change status (active/inactive/suspended), including reinstating
  TUTOR_ARCHIVE:             'tutor.archive',                 // archive a tutor — institute level
  TUTOR_MANAGE_BRANCHES:     'tutor.manage_branches',          // assign / remove a tutor's branch associations
  TUTOR_VIEW_SENSITIVE:      'tutor.view_sensitive_fields',    // date of birth, phone, alternate phone, e-mail, internal notes
  TUTOR_MANAGE_ACCOUNT_LINK: 'tutor.manage_account_link',      // link / unlink a tutor record to a TUTOR-role login account — institute level
});

// Batches (Module 12). Only permissions that are enforced exist: there is no batch.delete (a batch is archived, never
// removed). SUPER_ADMIN deliberately has NONE of them: a batch's roster names real students, and the platform view must
// not be a way to browse them (same reasoning as STUDENT, above). Assignment-scoped TUTOR visibility into batches is
// tracked in docs/modules/module-12/AUTHORIZATION.md as a planned follow-up.
const BATCH = Object.freeze({
  BATCH_CREATE:           'batch.create',
  BATCH_READ:             'batch.read',
  BATCH_UPDATE:           'batch.update',
  BATCH_ARCHIVE:          'batch.archive',             // institute level — a retention decision, like student.archive
  BATCH_MANAGE_STUDENTS:  'batch.manage_students',      // enroll / remove students
  BATCH_MANAGE_TUTORS:    'batch.manage_tutors',         // assign / remove tutors
});

// Institute Users (Module 10 / Prerequisite Repair). SUPER_ADMIN & BRANCH_ADMIN deliberately hold NONE of them:
// user provisioning, listing across the institute, and account-level status/role changes belong to INSTITUTE_ADMIN.
const USER = Object.freeze({
  USER_CREATE:        'user.create',         // provision an institute user account (admin, teacher, student, parent)
  USER_READ:          'user.read',           // list & inspect institute user accounts
  USER_UPDATE:        'user.update',         // update profile details or provisionable role
  USER_MANAGE_STATUS: 'user.manage_status',  // activate / deactivate / suspend another non-owner user
});

// Parent Portal (Module 15 Layer 1). Scoped exclusively to the signed-in PARENT user's own linked Parent profile and active children.
const PARENT_PORTAL = Object.freeze({
  PARENT_PORTAL_READ:           'parent_portal.read',
  PARENT_PORTAL_UPDATE_PROFILE: 'parent_portal.update_profile',
});

// Timetable Management (Module 16).
const TIMETABLE = Object.freeze({
  TIMETABLE_CREATE:   'timetable.create',
  TIMETABLE_READ:     'timetable.read',
  TIMETABLE_UPDATE:   'timetable.update',
  TIMETABLE_DELETE:   'timetable.delete',
  TIMETABLE_READ_OWN: 'timetable.read_own',
});

// Attendance Management (Module 17).
const ATTENDANCE = Object.freeze({
  ATTENDANCE_CREATE:         'attendance.create',
  ATTENDANCE_READ:           'attendance.read',
  ATTENDANCE_UPDATE:         'attendance.update',
  ATTENDANCE_DELETE:         'attendance.delete',
  ATTENDANCE_READ_OWN:       'attendance.read_own',
  ATTENDANCE_VIEW_ANALYTICS: 'attendance.view_analytics',
});

// Announcements Management (Module 19).
const ANNOUNCEMENT = Object.freeze({
  ANNOUNCEMENT_CREATE:        'announcement.create',
  ANNOUNCEMENT_READ:          'announcement.read',
  ANNOUNCEMENT_UPDATE:        'announcement.update',
  ANNOUNCEMENT_PUBLISH:       'announcement.publish',
  ANNOUNCEMENT_ARCHIVE:       'announcement.archive',
  ANNOUNCEMENT_DELETE:        'announcement.delete',
  ANNOUNCEMENT_VIEW_RECEIPTS: 'announcement.view_receipts',
});

// Batch Community & Discussion System (Module 20).
const COMMUNITY = Object.freeze({
  COMMUNITY_READ:            'community.read',
  COMMUNITY_READ_CHILD_FEED: 'community.read_child_feed',
  COMMUNITY_MANAGE:          'community.manage',
  COMMUNITY_POST:            'community.post',
  COMMUNITY_COMMENT:         'community.comment',
  COMMUNITY_REACT:           'community.react',
  COMMUNITY_PIN:             'community.pin',
  COMMUNITY_MODERATE:        'community.moderate',
  COMMUNITY_REPORT:          'community.report',
});

// Centralized File Management & Storage System (Module 21).
const FILE = Object.freeze({
  FILE_UPLOAD:     'file.upload',
  FILE_READ:       'file.read',
  FILE_MANAGE:     'file.manage',
  FILE_DELETE:     'file.delete',
  FILE_VIEW_USAGE: 'file.view_usage',
});

// Study Material Management System (Module 22).
const STUDY_MATERIAL = Object.freeze({
  STUDY_MATERIAL_CREATE:            'study_material.create',
  STUDY_MATERIAL_READ:              'study_material.read',
  STUDY_MATERIAL_UPDATE:            'study_material.update',
  STUDY_MATERIAL_PUBLISH:           'study_material.publish',
  STUDY_MATERIAL_ARCHIVE:           'study_material.archive',
  STUDY_MATERIAL_DELETE:            'study_material.delete',
  STUDY_MATERIAL_MANAGE_CATEGORIES: 'study_material.manage_categories',
});

// Assignment Management System (Module 24).
const ASSIGNMENT = Object.freeze({
  ASSIGNMENT_CREATE:   'assignment.create',
  ASSIGNMENT_READ:     'assignment.read',
  ASSIGNMENT_UPDATE:   'assignment.update',
  ASSIGNMENT_PUBLISH:  'assignment.publish',
  ASSIGNMENT_CLOSE:    'assignment.close',
  ASSIGNMENT_ARCHIVE:  'assignment.archive',
  ASSIGNMENT_DELETE:   'assignment.delete',
  ASSIGNMENT_SUBMIT:   'assignment.submit',
  ASSIGNMENT_EVALUATE: 'assignment.evaluate',
});

// Notifications & Real-Time Alerts (Module 25).
const NOTIFICATION = Object.freeze({
  NOTIFICATION_READ:   'notification.read',
  NOTIFICATION_MANAGE: 'notification.manage',
  NOTIFICATION_SEND:   'notification.send',
});

// Question Bank Management (Module 26). Staff-only: students, parents & super_admin hold none.
const QUESTION = Object.freeze({
  QUESTION_CREATE:  'question.create',
  QUESTION_READ:    'question.read',
  QUESTION_UPDATE:  'question.update',
  QUESTION_ARCHIVE: 'question.archive',
  QUESTION_IMPORT:  'question.import',
  QUESTION_EXPORT:  'question.export',
});

const QUESTION_BANK = Object.freeze({
  QUESTION_BANK_CREATE:       'question_bank.create',
  QUESTION_BANK_READ:         'question_bank.read',
  QUESTION_BANK_UPDATE:       'question_bank.update',
  QUESTION_BANK_ARCHIVE:      'question_bank.archive',
  QUESTION_BANK_MANAGE_ITEMS: 'question_bank.manage_items',
});

// Assessment Builder (Module 29). Student/Parent receive read-only access strictly to published/active/closed
// assessments in their assigned batches (never drafts or answer keys); Super Admin holds none.
const ASSESSMENT = Object.freeze({
  ASSESSMENT_CREATE:  'assessment.create',
  ASSESSMENT_READ:    'assessment.read',
  ASSESSMENT_UPDATE:  'assessment.update',
  ASSESSMENT_PUBLISH: 'assessment.publish',
  ASSESSMENT_CLOSE:   'assessment.close',
  ASSESSMENT_ARCHIVE: 'assessment.archive',
});

// Assessment Attempt Runtime (Module 30). Students own starting/saving/submitting their attempts;
// staff read/manage attempts within branch/batch scope; Parent holds read_own; Super Admin holds none.
const ASSESSMENT_ATTEMPT = Object.freeze({
  ASSESSMENT_ATTEMPT_START:    'assessment_attempt.start',
  ASSESSMENT_ATTEMPT_READ_OWN: 'assessment_attempt.read_own',
  ASSESSMENT_ATTEMPT_SAVE:     'assessment_attempt.save',
  ASSESSMENT_ATTEMPT_SUBMIT:   'assessment_attempt.submit',
  ASSESSMENT_ATTEMPT_READ:     'assessment_attempt.read',
  ASSESSMENT_ATTEMPT_MANAGE:   'assessment_attempt.manage',
});

// Assessment Evaluation Engine (Module 31). Staff triggers, manually grades, finalizes, and re-evaluates;
// Students & Parents hold read_own strictly subject to release policies; Super Admin holds none.
const EVALUATION = Object.freeze({
  EVALUATION_READ_OWN:    'evaluation.read_own',
  EVALUATION_READ:        'evaluation.read',
  EVALUATION_GRADE:       'evaluation.grade',
  EVALUATION_FINALIZE:    'evaluation.finalize',
  EVALUATION_RE_EVALUATE: 'evaluation.re_evaluate',
});

// Quiz System (Module 32). Staff manages institute/batch quizzes; Students play assigned/self-practice
// quizzes & read authorized results; Parents hold read-only visibility for children's quizzes.
const QUIZ = Object.freeze({
  QUIZ_CREATE:          'quiz.create',
  QUIZ_READ:            'quiz.read',
  QUIZ_UPDATE:          'quiz.update',
  QUIZ_PUBLISH:         'quiz.publish',
  QUIZ_ARCHIVE:         'quiz.archive',
  QUIZ_ATTEMPT:         'quiz.attempt',
  QUIZ_CREATE_PRACTICE: 'quiz.create_practice',
});

// Result Management System (Module 33). Owner/Branch Admin hold full publication/archive controls;
// Tutor holds draft consolidation, finalization, correction & export in scope; Student & Parent hold read_own strictly on published results.
const RESULT = Object.freeze({
  RESULT_READ_OWN: 'result.read_own',
  RESULT_READ:     'result.read',
  RESULT_CREATE:   'result.create',
  RESULT_FINALIZE: 'result.finalize',
  RESULT_PUBLISH:  'result.publish',
  RESULT_CORRECT:  'result.correct',
  RESULT_ARCHIVE:  'result.archive',
  RESULT_EXPORT:   'result.export',
});

// Student Performance Analytics (Module 34). Student & Parent hold read_own for personal/child views;
// Staff holds read scoped by branch/batch assignment; Super Admin holds none.
const STUDENT_ANALYTICS = Object.freeze({
  STUDENT_ANALYTICS_READ_OWN: 'student_analytics.read_own',
  STUDENT_ANALYTICS_READ:     'student_analytics.read',
});

// Batch Analytics (Module 35). Staff holds read & export scoped by branch/assigned batches;
// Student & Parent hold none (no peer comparison); Super Admin holds only anonymized platform totals.
const BATCH_ANALYTICS = Object.freeze({
  BATCH_ANALYTICS_READ:     'batch_analytics.read',
  BATCH_ANALYTICS_EXPORT:   'batch_analytics.export',
  BATCH_ANALYTICS_PLATFORM: 'batch_analytics.platform',
});

// Fee Management (Module 36). Owner holds full institute fee operations + approval;
// Branch Admin holds branch-scoped operations (requests concessions without approving own/institute approvals);
// Student & Parent hold read_own; Tutor & Super Admin hold NO student fee permissions.
const FEE = Object.freeze({
  FEE_STRUCTURE_MANAGE:    'fee_structure.manage',
  FEE_STRUCTURE_READ:      'fee_structure.read',
  FEE_ASSIGN:              'fee.assign',
  FEE_READ:                'fee.read',
  FEE_MANAGE_INSTALLMENTS: 'fee.manage_installments',
  FEE_CONCESSION_REQUEST:  'fee.concession_request',
  FEE_CONCESSION_APPROVE:  'fee.concession_approve',
  FEE_LATE_FEE_MANAGE:     'fee.late_fee_manage',
  FEE_READ_OWN:            'fee.read_own',
});

// Payment Records System (Module 37). Owner holds full collection, verification, reversal, correction & refund approvals;
// Branch Admin records/verifies/requests within granted branches; Student & Parent hold read_own; Tutor & Super Admin hold NONE.
const PAYMENT = Object.freeze({
  PAYMENT_RECORD:          'payment.record',
  PAYMENT_READ:            'payment.read',
  PAYMENT_VERIFY:          'payment.verify',
  PAYMENT_REVERSE:         'payment.reverse',
  PAYMENT_CORRECT_REQUEST: 'payment.correct_request',
  PAYMENT_CORRECT_APPROVE: 'payment.correct_approve',
  PAYMENT_REFUND_REQUEST:  'payment.refund_request',
  PAYMENT_REFUND_APPROVE:  'payment.refund_approve',
  PAYMENT_REFUND_PROCESS:  'payment.refund_process',
  PAYMENT_EXPORT:          'payment.export',
  PAYMENT_RECONCILE:       'payment.reconcile',
  PAYMENT_READ_OWN:        'payment.read_own',
});

const PERMISSIONS = Object.freeze({
  ...BRANCH,
  ...SAAS,
  ...DASHBOARD,
  ...STUDENT,
  ...COURSE,
  ...SUBJECT,
  ...SESSION,
  ...PARENT,
  ...TUTOR,
  ...BATCH,
  ...USER,
  ...PARENT_PORTAL,
  ...TIMETABLE,
  ...ATTENDANCE,
  ...ANNOUNCEMENT,
  ...COMMUNITY,
  ...FILE,
  ...STUDY_MATERIAL,
  ...ASSIGNMENT,
  ...NOTIFICATION,
  ...QUESTION,
  ...QUESTION_BANK,
  ...ASSESSMENT,
  ...ASSESSMENT_ATTEMPT,
  ...EVALUATION,
  ...QUIZ,
  ...RESULT,
  ...STUDENT_ANALYTICS,
  ...BATCH_ANALYTICS,
  ...FEE,
  ...PAYMENT,
});

const BRANCH_PERMISSIONS = Object.freeze(Object.values(BRANCH));
const DASHBOARD_PERMISSIONS = Object.freeze(Object.values(DASHBOARD));
const STUDENT_PERMISSIONS = Object.freeze(Object.values(STUDENT));
const COURSE_PERMISSIONS = Object.freeze(Object.values(COURSE));
const SUBJECT_PERMISSIONS = Object.freeze(Object.values(SUBJECT));
const SESSION_PERMISSIONS = Object.freeze(Object.values(SESSION));
const PARENT_PERMISSIONS = Object.freeze(Object.values(PARENT));
const TUTOR_PERMISSIONS = Object.freeze(Object.values(TUTOR));
const BATCH_PERMISSIONS = Object.freeze(Object.values(BATCH));
const USER_PERMISSIONS = Object.freeze(Object.values(USER));
const PARENT_PORTAL_PERMISSIONS = Object.freeze(Object.values(PARENT_PORTAL));
const TIMETABLE_PERMISSIONS = Object.freeze(Object.values(TIMETABLE));
const ATTENDANCE_PERMISSIONS = Object.freeze(Object.values(ATTENDANCE));
const ANNOUNCEMENT_PERMISSIONS = Object.freeze(Object.values(ANNOUNCEMENT));
const COMMUNITY_PERMISSIONS = Object.freeze(Object.values(COMMUNITY));
const FILE_PERMISSIONS = Object.freeze(Object.values(FILE));
const STUDY_MATERIAL_PERMISSIONS = Object.freeze(Object.values(STUDY_MATERIAL));
const ASSIGNMENT_PERMISSIONS = Object.freeze(Object.values(ASSIGNMENT));
const NOTIFICATION_PERMISSIONS = Object.freeze(Object.values(NOTIFICATION));
const QUESTION_PERMISSIONS = Object.freeze(Object.values(QUESTION));
const QUESTION_BANK_PERMISSIONS = Object.freeze(Object.values(QUESTION_BANK));
const ASSESSMENT_PERMISSIONS = Object.freeze(Object.values(ASSESSMENT));
const ASSESSMENT_ATTEMPT_PERMISSIONS = Object.freeze(Object.values(ASSESSMENT_ATTEMPT));
const EVALUATION_PERMISSIONS = Object.freeze(Object.values(EVALUATION));
const QUIZ_PERMISSIONS = Object.freeze(Object.values(QUIZ));
const RESULT_PERMISSIONS = Object.freeze(Object.values(RESULT));
const STUDENT_ANALYTICS_PERMISSIONS = Object.freeze(Object.values(STUDENT_ANALYTICS));
const BATCH_ANALYTICS_PERMISSIONS = Object.freeze(Object.values(BATCH_ANALYTICS));
const FEE_PERMISSIONS = Object.freeze(Object.values(FEE));
const PAYMENT_PERMISSIONS = Object.freeze(Object.values(PAYMENT));
const ALL_PERMISSIONS = Object.freeze(Object.values(PERMISSIONS));

const ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS = Object.freeze([
  ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ,
  ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_MANAGE,
]);

const EVALUATION_STAFF_PERMISSIONS = Object.freeze([
  EVALUATION.EVALUATION_READ,
  EVALUATION.EVALUATION_GRADE,
  EVALUATION.EVALUATION_FINALIZE,
  EVALUATION.EVALUATION_RE_EVALUATE,
]);

const QUIZ_STAFF_PERMISSIONS = Object.freeze([
  QUIZ.QUIZ_CREATE,
  QUIZ.QUIZ_READ,
  QUIZ.QUIZ_UPDATE,
  QUIZ.QUIZ_PUBLISH,
  QUIZ.QUIZ_ARCHIVE,
]);

const RESULT_ADMIN_PERMISSIONS = Object.freeze([
  RESULT.RESULT_READ,
  RESULT.RESULT_CREATE,
  RESULT.RESULT_FINALIZE,
  RESULT.RESULT_PUBLISH,
  RESULT.RESULT_CORRECT,
  RESULT.RESULT_ARCHIVE,
  RESULT.RESULT_EXPORT,
]);

const RESULT_TUTOR_PERMISSIONS = Object.freeze([
  RESULT.RESULT_READ,
  RESULT.RESULT_CREATE,
  RESULT.RESULT_FINALIZE,
  RESULT.RESULT_CORRECT,
  RESULT.RESULT_EXPORT,
]);

const BATCH_ANALYTICS_STAFF_PERMISSIONS = Object.freeze([
  BATCH_ANALYTICS.BATCH_ANALYTICS_READ,
  BATCH_ANALYTICS.BATCH_ANALYTICS_EXPORT,
]);

const FEE_BRANCH_ADMIN_PERMISSIONS = Object.freeze([
  FEE.FEE_STRUCTURE_MANAGE,
  FEE.FEE_STRUCTURE_READ,
  FEE.FEE_ASSIGN,
  FEE.FEE_READ,
  FEE.FEE_MANAGE_INSTALLMENTS,
  FEE.FEE_CONCESSION_REQUEST,
  FEE.FEE_LATE_FEE_MANAGE,
]);

const FEE_OWNER_PERMISSIONS = Object.freeze([
  ...FEE_BRANCH_ADMIN_PERMISSIONS,
  FEE.FEE_CONCESSION_APPROVE,
]);

const PAYMENT_BRANCH_ADMIN_PERMISSIONS = Object.freeze([
  PAYMENT.PAYMENT_RECORD,
  PAYMENT.PAYMENT_READ,
  PAYMENT.PAYMENT_VERIFY,
  PAYMENT.PAYMENT_CORRECT_REQUEST,
  PAYMENT.PAYMENT_REFUND_REQUEST,
  PAYMENT.PAYMENT_EXPORT,
  PAYMENT.PAYMENT_RECONCILE,
]);

const PAYMENT_OWNER_PERMISSIONS = Object.freeze([
  ...PAYMENT_BRANCH_ADMIN_PERMISSIONS,
  PAYMENT.PAYMENT_REVERSE,
  PAYMENT.PAYMENT_CORRECT_APPROVE,
  PAYMENT.PAYMENT_REFUND_APPROVE,
  PAYMENT.PAYMENT_REFUND_PROCESS,
]);

const ASSIGNMENT_STAFF_PERMISSIONS = Object.freeze(
  ASSIGNMENT_PERMISSIONS.filter((p) => p !== ASSIGNMENT.ASSIGNMENT_SUBMIT)
);

const COMMUNITY_STAFF_PERMISSIONS = Object.freeze(
  COMMUNITY_PERMISSIONS.filter((p) => p !== COMMUNITY.COMMUNITY_READ_CHILD_FEED)
);

const ROLE_PERMISSIONS = Object.freeze({
  [ROLES.SUPER_ADMIN]: new Set([
    ...BRANCH_PERMISSIONS,
    SAAS.PLAN_READ,
    SAAS.PLAN_MANAGE,
    SAAS.SUBSCRIPTION_READ,
    SAAS.SUBSCRIPTION_MANAGE,
    SAAS.SUBSCRIPTION_START_TRIAL,
    SAAS.SUBSCRIPTION_CANCEL,
    SAAS.ENTITLEMENT_READ,
    DASHBOARD.DASHBOARD_PLATFORM,
    FILE.FILE_VIEW_USAGE,
    ...NOTIFICATION_PERMISSIONS,
    BATCH_ANALYTICS.BATCH_ANALYTICS_PLATFORM,
  ]),
  [ROLES.INSTITUTE_ADMIN]: new Set([
    ...BRANCH_PERMISSIONS,
    SAAS.PLAN_READ,
    SAAS.SUBSCRIPTION_READ,
    SAAS.SUBSCRIPTION_START_TRIAL,
    SAAS.SUBSCRIPTION_CANCEL,
    SAAS.SUBSCRIPTION_REQUEST_CHANGE,
    SAAS.ENTITLEMENT_READ,
    DASHBOARD.DASHBOARD_INSTITUTE,
    DASHBOARD.DASHBOARD_BRANCH,
    ...STUDENT_PERMISSIONS,
    ...COURSE_PERMISSIONS,
    ...SUBJECT_PERMISSIONS,
    // the institute's academic calendar is theirs to define, including which session is current
    ...SESSION_PERMISSIONS,
    ...PARENT_PERMISSIONS,
    ...TUTOR_PERMISSIONS,
    ...BATCH_PERMISSIONS,
    // user account provisioning & management (institute-wide)
    ...USER_PERMISSIONS,
    TIMETABLE.TIMETABLE_CREATE,
    TIMETABLE.TIMETABLE_READ,
    TIMETABLE.TIMETABLE_UPDATE,
    TIMETABLE.TIMETABLE_DELETE,
    ATTENDANCE.ATTENDANCE_CREATE,
    ATTENDANCE.ATTENDANCE_READ,
    ATTENDANCE.ATTENDANCE_UPDATE,
    ATTENDANCE.ATTENDANCE_DELETE,
    ATTENDANCE.ATTENDANCE_VIEW_ANALYTICS,
    ...ANNOUNCEMENT_PERMISSIONS,
    ...COMMUNITY_STAFF_PERMISSIONS,
    ...FILE_PERMISSIONS,
    ...STUDY_MATERIAL_PERMISSIONS,
    ...ASSIGNMENT_STAFF_PERMISSIONS,
    ...NOTIFICATION_PERMISSIONS,
    ...QUESTION_PERMISSIONS,
    ...QUESTION_BANK_PERMISSIONS,
    ...ASSESSMENT_PERMISSIONS,
    ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
    ...EVALUATION_STAFF_PERMISSIONS,
    ...QUIZ_STAFF_PERMISSIONS,
    ...RESULT_ADMIN_PERMISSIONS,
    STUDENT_ANALYTICS.STUDENT_ANALYTICS_READ,
    ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
    ...FEE_OWNER_PERMISSIONS,
    ...PAYMENT_OWNER_PERMISSIONS,
  ]),
  [ROLES.BRANCH_ADMIN]: new Set([
    BRANCH.BRANCH_READ,
    BRANCH.BRANCH_UPDATE,
    BRANCH.BRANCH_MANAGE_SETTINGS,
    BRANCH.BRANCH_READ_MEMBERS,
    SAAS.ENTITLEMENT_READ, // may see what the plan allows; never billing
    DASHBOARD.DASHBOARD_BRANCH,
    // students of their granted branches — everything except archiving (a retention decision that stays at institute level)
    STUDENT.STUDENT_CREATE,
    STUDENT.STUDENT_READ,
    STUDENT.STUDENT_UPDATE,
    STUDENT.STUDENT_MANAGE_STATUS,
    STUDENT.STUDENT_VIEW_SENSITIVE,
    // the course/subject catalog is read-only for a branch admin (docs/modules/module-13/AUTHORIZATION.md)
    COURSE.COURSE_READ,
    SUBJECT.SUBJECT_READ,
    // a branch administrator operates WITHIN the institute's academic calendar but does not define it
    SESSION.SESSION_READ,
    // parents/guardians of students in their granted branches — everything except archiving a parent record
    PARENT.PARENT_CREATE,
    PARENT.PARENT_READ,
    PARENT.PARENT_UPDATE,
    PARENT.PARENT_MANAGE_RELATIONSHIPS,
    PARENT.PARENT_VIEW_SENSITIVE,
    // tutors assigned to their granted branches — everything except archiving and account-linking (institute level — AUTHORIZATION.md)
    TUTOR.TUTOR_CREATE,
    TUTOR.TUTOR_READ,
    TUTOR.TUTOR_UPDATE,
    TUTOR.TUTOR_MANAGE_STATUS,
    TUTOR.TUTOR_MANAGE_BRANCHES,
    TUTOR.TUTOR_VIEW_SENSITIVE,
    // batches of their granted branches — everything except archiving, same reasoning as students
    BATCH.BATCH_CREATE,
    BATCH.BATCH_READ,
    BATCH.BATCH_UPDATE,
    BATCH.BATCH_MANAGE_STUDENTS,
    BATCH.BATCH_MANAGE_TUTORS,
    TIMETABLE.TIMETABLE_CREATE,
    TIMETABLE.TIMETABLE_READ,
    TIMETABLE.TIMETABLE_UPDATE,
    TIMETABLE.TIMETABLE_DELETE,
    ATTENDANCE.ATTENDANCE_CREATE,
    ATTENDANCE.ATTENDANCE_READ,
    ATTENDANCE.ATTENDANCE_UPDATE,
    ATTENDANCE.ATTENDANCE_DELETE,
    ATTENDANCE.ATTENDANCE_VIEW_ANALYTICS,
    ...ANNOUNCEMENT_PERMISSIONS,
    ...COMMUNITY_STAFF_PERMISSIONS,
    ...FILE_PERMISSIONS,
    STUDY_MATERIAL.STUDY_MATERIAL_CREATE,
    STUDY_MATERIAL.STUDY_MATERIAL_READ,
    STUDY_MATERIAL.STUDY_MATERIAL_UPDATE,
    STUDY_MATERIAL.STUDY_MATERIAL_PUBLISH,
    STUDY_MATERIAL.STUDY_MATERIAL_ARCHIVE,
    STUDY_MATERIAL.STUDY_MATERIAL_DELETE,
    ...ASSIGNMENT_STAFF_PERMISSIONS,
    ...NOTIFICATION_PERMISSIONS,
    ...QUESTION_PERMISSIONS,
    ...QUESTION_BANK_PERMISSIONS,
    ...ASSESSMENT_PERMISSIONS,
    ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
    ...EVALUATION_STAFF_PERMISSIONS,
    ...QUIZ_STAFF_PERMISSIONS,
    ...RESULT_ADMIN_PERMISSIONS,
    STUDENT_ANALYTICS.STUDENT_ANALYTICS_READ,
    ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
    ...FEE_BRANCH_ADMIN_PERMISSIONS,
    ...PAYMENT_BRANCH_ADMIN_PERMISSIONS,
  ]),
  // Tutor marks/inspects attendance, manages scoped announcements, and curates assigned batch study materials.
  [ROLES.TUTOR]:   new Set([
    BRANCH.BRANCH_READ,
    SAAS.ENTITLEMENT_READ,
    TIMETABLE.TIMETABLE_READ_OWN,
    ATTENDANCE.ATTENDANCE_CREATE,
    ATTENDANCE.ATTENDANCE_READ,
    ATTENDANCE.ATTENDANCE_UPDATE,
    ATTENDANCE.ATTENDANCE_READ_OWN,
    ATTENDANCE.ATTENDANCE_VIEW_ANALYTICS,
    ANNOUNCEMENT.ANNOUNCEMENT_CREATE,
    ANNOUNCEMENT.ANNOUNCEMENT_READ,
    ANNOUNCEMENT.ANNOUNCEMENT_UPDATE,
    ANNOUNCEMENT.ANNOUNCEMENT_PUBLISH,
    ANNOUNCEMENT.ANNOUNCEMENT_ARCHIVE,
    ANNOUNCEMENT.ANNOUNCEMENT_VIEW_RECEIPTS,
    ...COMMUNITY_STAFF_PERMISSIONS,
    FILE.FILE_UPLOAD,
    FILE.FILE_READ,
    FILE.FILE_DELETE,
    STUDY_MATERIAL.STUDY_MATERIAL_CREATE,
    STUDY_MATERIAL.STUDY_MATERIAL_READ,
    STUDY_MATERIAL.STUDY_MATERIAL_UPDATE,
    STUDY_MATERIAL.STUDY_MATERIAL_PUBLISH,
    STUDY_MATERIAL.STUDY_MATERIAL_ARCHIVE,
    STUDY_MATERIAL.STUDY_MATERIAL_DELETE,
    ...ASSIGNMENT_STAFF_PERMISSIONS,
    ...NOTIFICATION_PERMISSIONS,
    ...QUESTION_PERMISSIONS,
    ...QUESTION_BANK_PERMISSIONS,
    ...ASSESSMENT_PERMISSIONS,
    ...ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
    ...EVALUATION_STAFF_PERMISSIONS,
    ...QUIZ_STAFF_PERMISSIONS,
    ...RESULT_TUTOR_PERMISSIONS,
    STUDENT_ANALYTICS.STUDENT_ANALYTICS_READ,
    ...BATCH_ANALYTICS_STAFF_PERMISSIONS,
  ]),
  [ROLES.STUDENT]: new Set([
    BRANCH.BRANCH_READ,
    SAAS.ENTITLEMENT_READ,
    TIMETABLE.TIMETABLE_READ_OWN,
    ATTENDANCE.ATTENDANCE_READ_OWN,
    ANNOUNCEMENT.ANNOUNCEMENT_READ,
    COMMUNITY.COMMUNITY_READ,
    COMMUNITY.COMMUNITY_POST,
    COMMUNITY.COMMUNITY_COMMENT,
    COMMUNITY.COMMUNITY_REACT,
    COMMUNITY.COMMUNITY_REPORT,
    FILE.FILE_UPLOAD,
    FILE.FILE_READ,
    FILE.FILE_DELETE,
    STUDY_MATERIAL.STUDY_MATERIAL_READ,
    ASSIGNMENT.ASSIGNMENT_READ,
    ASSIGNMENT.ASSIGNMENT_SUBMIT,
    ASSESSMENT.ASSESSMENT_READ,
    ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_START,
    ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ_OWN,
    ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_SAVE,
    ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_SUBMIT,
    EVALUATION.EVALUATION_READ_OWN,
    QUIZ.QUIZ_READ,
    QUIZ.QUIZ_ATTEMPT,
    QUIZ.QUIZ_CREATE_PRACTICE,
    RESULT.RESULT_READ_OWN,
    STUDENT_ANALYTICS.STUDENT_ANALYTICS_READ_OWN,
    FEE.FEE_READ_OWN,
    PAYMENT.PAYMENT_READ_OWN,
    NOTIFICATION.NOTIFICATION_READ,
    NOTIFICATION.NOTIFICATION_MANAGE,
  ]),
  [ROLES.PARENT]:  new Set([
    BRANCH.BRANCH_READ,
    SAAS.ENTITLEMENT_READ,
    ...PARENT_PORTAL_PERMISSIONS,
    TIMETABLE.TIMETABLE_READ_OWN,
    ATTENDANCE.ATTENDANCE_READ_OWN,
    ANNOUNCEMENT.ANNOUNCEMENT_READ,
    COMMUNITY.COMMUNITY_READ_CHILD_FEED,
    FILE.FILE_READ,
    STUDY_MATERIAL.STUDY_MATERIAL_READ,
    ASSIGNMENT.ASSIGNMENT_READ,
    ASSESSMENT.ASSESSMENT_READ,
    ASSESSMENT_ATTEMPT.ASSESSMENT_ATTEMPT_READ_OWN,
    EVALUATION.EVALUATION_READ_OWN,
    QUIZ.QUIZ_READ,
    RESULT.RESULT_READ_OWN,
    STUDENT_ANALYTICS.STUDENT_ANALYTICS_READ_OWN,
    FEE.FEE_READ_OWN,
    PAYMENT.PAYMENT_READ_OWN,
    NOTIFICATION.NOTIFICATION_READ,
    NOTIFICATION.NOTIFICATION_MANAGE,
  ]),
});

/** Does this role hold the permission at all (ignoring which branch)? Unknown role → false. */
const roleHasPermission = (role, permission) => {
  if (typeof role !== 'string' || !Object.hasOwn(ROLE_PERMISSIONS, role)) return false;
  return ROLE_PERMISSIONS[role].has(permission);
};

/** Permissions a role holds, as a stable array (for the client to gate UI — never a boundary). */
const permissionsForRole = (role) => {
  if (typeof role !== 'string' || !Object.hasOwn(ROLE_PERMISSIONS, role)) return [];
  return ALL_PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));
};

module.exports = {
  PERMISSIONS,
  BRANCH_PERMISSIONS,
  DASHBOARD_PERMISSIONS,
  STUDENT_PERMISSIONS,
  COURSE,
  COURSE_PERMISSIONS,
  SUBJECT,
  SUBJECT_PERMISSIONS,
  SESSION,
  SESSION_PERMISSIONS,
  PARENT,
  PARENT_PERMISSIONS,
  TUTOR,
  TUTOR_PERMISSIONS,
  BATCH,
  BATCH_PERMISSIONS,
  USER,
  USER_PERMISSIONS,
  PARENT_PORTAL,
  PARENT_PORTAL_PERMISSIONS,
  TIMETABLE,
  TIMETABLE_PERMISSIONS,
  ATTENDANCE,
  ATTENDANCE_PERMISSIONS,
  ANNOUNCEMENT,
  ANNOUNCEMENT_PERMISSIONS,
  COMMUNITY,
  COMMUNITY_PERMISSIONS,
  COMMUNITY_STAFF_PERMISSIONS,
  FILE,
  FILE_PERMISSIONS,
  STUDY_MATERIAL,
  STUDY_MATERIAL_PERMISSIONS,
  ASSIGNMENT,
  ASSIGNMENT_PERMISSIONS,
  NOTIFICATION,
  NOTIFICATION_PERMISSIONS,
  QUESTION,
  QUESTION_PERMISSIONS,
  QUESTION_BANK,
  QUESTION_BANK_PERMISSIONS,
  ASSESSMENT,
  ASSESSMENT_PERMISSIONS,
  ASSESSMENT_ATTEMPT,
  ASSESSMENT_ATTEMPT_PERMISSIONS,
  ASSESSMENT_ATTEMPT_STAFF_PERMISSIONS,
  EVALUATION,
  EVALUATION_PERMISSIONS,
  EVALUATION_STAFF_PERMISSIONS,
  QUIZ,
  QUIZ_PERMISSIONS,
  QUIZ_STAFF_PERMISSIONS,
  RESULT,
  RESULT_PERMISSIONS,
  RESULT_ADMIN_PERMISSIONS,
  RESULT_TUTOR_PERMISSIONS,
  STUDENT_ANALYTICS,
  STUDENT_ANALYTICS_PERMISSIONS,
  BATCH_ANALYTICS,
  BATCH_ANALYTICS_PERMISSIONS,
  BATCH_ANALYTICS_STAFF_PERMISSIONS,
  FEE,
  FEE_PERMISSIONS,
  FEE_OWNER_PERMISSIONS,
  FEE_BRANCH_ADMIN_PERMISSIONS,
  PAYMENT,
  PAYMENT_PERMISSIONS,
  PAYMENT_OWNER_PERMISSIONS,
  PAYMENT_BRANCH_ADMIN_PERMISSIONS,
  ALL_PERMISSIONS,
  ROLE_PERMISSIONS,
  roleHasPermission,
  permissionsForRole,
};
