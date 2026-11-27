// server/src/services/parentPortal.service.js
// Parent Portal (Module 15 Layer 1) business logic.
// Strictly scoped to the authenticated PARENT login account's own linked Parent profile
// (`resolveLinkedParentForUser`) and its active `StudentGuardian` relationships within `access.instituteId`.
// Consumes ONLY verified Modules 00–14 models; never fabricates unbuilt Attendance, Assessments, Assignments, Fees, or Messaging data.

const Institute = require('../models/Institute');
const User = require('../models/User');
const Parent = require('../models/Parent');
const StudentGuardian = require('../models/StudentGuardian');
const Student = require('../models/Student');
const Branch = require('../models/Branch');
const Batch = require('../models/Batch');
const Tutor = require('../models/Tutor');
const AcademicSession = require('../models/AcademicSession');
const AppError = require('../utils/AppError');
const { decide } = require('../authorization/accessContext');
const { PERMISSIONS } = require('../authorization/permissions');
const { resolveLinkedParentForUser } = require('./parent.policy');
const { searchTermsFor, dedupeKeyFor } = require('../parent/derive');
const { recordParentEvent } = require('../parent/events');
const { getChildAttendanceSummariesMap } = require('./attendance.service');
const { parse, objectIdSchema, updateSelfParentProfileSchema } = require('../validators/parentPortal.validator');

const { GUARDIAN_LINK_STATUS } = StudentGuardian;

const FUTURE_MODULES_STATUS = Object.freeze({
  attendance: Object.freeze({ available: true, status: 'active' }),
  assessments: Object.freeze({ available: false, status: 'coming_soon' }),
  assignments: Object.freeze({ available: false, status: 'coming_soon' }),
  fees: Object.freeze({ available: false, status: 'coming_soon' }),
  announcements: Object.freeze({ available: true, status: 'active' }),
  studyMaterials: Object.freeze({ available: true, status: 'active' }),
});

const fullNameOf = (person) =>
  [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ').trim();

const assertPortalAllowed = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};

const sessionDTO = (s) =>
  s
    ? {
        id: String(s._id),
        name: s.name,
        sessionCode: s.sessionCode,
        status: s.status,
        isCurrent: !!s.isCurrent,
        startDate: s.startDate,
        endDate: s.endDate,
        branchId: s.branchId ? String(s.branchId) : null,
      }
    : null;

const tutorSummaryDTO = (t) => ({
  id: String(t._id),
  fullName: fullNameOf(t),
  qualificationSummary: t.qualificationSummary || '',
  specialization: t.specialization || '',
  expertiseSubjects: Array.isArray(t.expertiseSubjects) ? t.expertiseSubjects : [],
});

const loadCurrentAcademicSession = async (instituteId, childBranchIds = null) => {
  const session = await AcademicSession.findOne({
    status: 'active',
    isCurrent: true,
    archivedAt: null,
  })
    .byTenant(instituteId)
    .select('name sessionCode status isCurrent startDate endDate branchId')
    .lean();

  if (!session) return null;
  if (session.branchId && Array.isArray(childBranchIds)) {
    const allowed = childBranchIds.some((id) => String(id) === String(session.branchId));
    if (!allowed) return null;
  }
  return sessionDTO(session);
};

const buildPortalProfileResponse = ({ parent, user, institute, childrenCount }) => ({
  parent: {
    id: String(parent._id),
    firstName: parent.firstName,
    middleName: parent.middleName || '',
    lastName: parent.lastName || '',
    fullName: fullNameOf(parent),
    email: parent.email || '',
    phone: parent.phone || '',
    alternatePhone: parent.alternatePhone || '',
    preferredLanguage: parent.preferredLanguage || 'en',
    status: parent.status,
  },
  account: user
    ? {
        id: String(user._id),
        fullName: user.fullName,
        email: user.email || '',
        phone: user.phone || '',
        preferredLanguage: user.profile?.preferredLanguage || parent.preferredLanguage || 'en',
        lastLoginAt: user.lastLoginAt || null,
      }
    : null,
  institute: institute
    ? { id: String(institute._id), name: institute.name }
    : null,
  childrenCount,
  modulesStatus: FUTURE_MODULES_STATUS,
});

// ─── Self profile ─────────────────────────────────────────────────────────────
const getMyPortalProfile = async (access) => {
  assertPortalAllowed(access, PERMISSIONS.PARENT_PORTAL_READ);
  const parent = await resolveLinkedParentForUser(access);

  const [user, institute, childrenCount] = await Promise.all([
    User.findOne({ _id: access.userId, instituteId: access.instituteId })
      .select('fullName email phone profile.preferredLanguage lastLoginAt')
      .lean(),
    Institute.findById(access.instituteId).select('name').lean(),
    StudentGuardian.countDocuments({ parentId: parent._id, status: GUARDIAN_LINK_STATUS.ACTIVE }).byTenant(access.instituteId),
  ]);

  return buildPortalProfileResponse({ parent, user, institute, childrenCount });
};

const updateMyPortalProfile = async (access, rawBody = {}) => {
  assertPortalAllowed(access, PERMISSIONS.PARENT_PORTAL_UPDATE_PROFILE);
  const parent = await resolveLinkedParentForUser(access);
  const input = parse(updateSelfParentProfileSchema, rawBody);

  const merged = { ...parent, ...input };
  if (!merged.phone && !merged.email) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', {
      code: 'VALIDATION_ERROR',
      errors: { phone: 'Provide a phone number or an email address.' },
    });
  }

  const changed = Object.entries(input)
    .filter(([key, value]) => value !== undefined && (parent[key] || '') !== value)
    .map(([key]) => key);

  let currentParent = parent;
  if (changed.length > 0) {
    const $set = {
      ...input,
      searchTerms: searchTermsFor(merged),
      dedupeKey: dedupeKeyFor(merged),
      updatedBy: access.userId,
    };

    const updated = await Parent.findOneAndUpdate(
      { _id: parent._id, archivedAt: null, status: 'active', linkedUserId: access.userId },
      { $set },
      { new: true, runValidators: true }
    )
      .byTenant(access.instituteId)
      .lean();

    if (!updated) {
      throw AppError.conflict('Your parent profile was changed or unlinked. Reload and try again.', {
        code: 'STALE_PARENT',
      });
    }
    currentParent = updated;

    if (input.preferredLanguage !== undefined) {
      await User.updateOne(
        { _id: access.userId, instituteId: access.instituteId },
        { $set: { 'profile.preferredLanguage': input.preferredLanguage } }
      );
    }

    await recordParentEvent(access, { parentId: currentParent._id }, { type: 'PARENT_UPDATED', fields: changed });
  }

  const [user, institute, childrenCount] = await Promise.all([
    User.findOne({ _id: access.userId, instituteId: access.instituteId })
      .select('fullName email phone profile.preferredLanguage lastLoginAt')
      .lean(),
    Institute.findById(access.instituteId).select('name').lean(),
    StudentGuardian.countDocuments({ parentId: currentParent._id, status: GUARDIAN_LINK_STATUS.ACTIVE }).byTenant(access.instituteId),
  ]);

  return buildPortalProfileResponse({ parent: currentParent, user, institute, childrenCount });
};

// ─── Linked children overview ─────────────────────────────────────────────────
const getMyChildren = async (access) => {
  assertPortalAllowed(access, PERMISSIONS.PARENT_PORTAL_READ);
  const parent = await resolveLinkedParentForUser(access);

  const links = await StudentGuardian.find({
    parentId: parent._id,
    status: GUARDIAN_LINK_STATUS.ACTIVE,
  })
    .byTenant(access.instituteId)
    .sort({ isPrimary: -1, createdAt: 1 })
    .lean();

  if (links.length === 0) {
    const currentSession = await loadCurrentAcademicSession(access.instituteId, []);
    return {
      parent: { id: String(parent._id), fullName: fullNameOf(parent) },
      currentSession,
      children: [],
      modulesStatus: FUTURE_MODULES_STATUS,
    };
  }

  const studentIds = links.map((l) => l.studentId);
  const students = await Student.find({ _id: { $in: studentIds }, archivedAt: null })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber grade schoolName status admissionDate branchId')
    .lean();

  const studentById = new Map(students.map((s) => [String(s._id), s]));
  const activeStudentIds = students.map((s) => s._id);
  const branchIds = [...new Set(students.map((s) => String(s.branchId)))];

  const [branches, batches, currentSession, attendanceMap] = await Promise.all([
    branchIds.length
      ? Branch.find({ _id: { $in: branchIds } }).byTenant(access.instituteId).select('name code status').lean()
      : [],
    activeStudentIds.length
      ? Batch.find({ 'students.studentId': { $in: activeStudentIds }, archivedAt: null, status: 'active' })
          .byTenant(access.instituteId)
          .select('name batchCode startDate endDate tutors students.studentId')
          .lean()
      : [],
    loadCurrentAcademicSession(access.instituteId, branchIds),
    getChildAttendanceSummariesMap(access.instituteId, activeStudentIds),
  ]);

  const branchById = new Map(branches.map((b) => [String(b._id), b]));
  const batchesByStudent = new Map(activeStudentIds.map((id) => [String(id), []]));
  for (const batch of batches) {
    const enrolledIds = new Set((batch.students || []).map((s) => String(s.studentId)));
    const batchSummary = {
      id: String(batch._id),
      name: batch.name,
      batchCode: batch.batchCode,
      startDate: batch.startDate || null,
      endDate: batch.endDate || null,
      tutorCount: Array.isArray(batch.tutors) ? batch.tutors.length : 0,
    };
    for (const sid of activeStudentIds) {
      if (enrolledIds.has(String(sid))) {
        batchesByStudent.get(String(sid)).push(batchSummary);
      }
    }
  }

  const children = [];
  for (const rel of links) {
    const s = studentById.get(String(rel.studentId));
    if (!s) continue;
    const branch = branchById.get(String(s.branchId));
    children.push({
      id: String(s._id),
      admissionNumber: s.admissionNumber,
      firstName: s.firstName,
      middleName: s.middleName || '',
      lastName: s.lastName || '',
      fullName: fullNameOf(s),
      grade: s.grade || '',
      schoolName: s.schoolName || '',
      status: s.status,
      admissionDate: s.admissionDate,
      branch: branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null,
      relationship: {
        id: String(rel._id),
        relationshipType: rel.relationshipType,
        isPrimary: !!rel.isPrimary,
        isEmergencyContact: !!rel.isEmergencyContact,
      },
      batches: batchesByStudent.get(String(s._id)) || [],
      attendanceSummary: attendanceMap.get(String(s._id)) || null,
    });
  }

  return {
    parent: { id: String(parent._id), fullName: fullNameOf(parent) },
    currentSession,
    children,
    modulesStatus: FUTURE_MODULES_STATUS,
  };
};

// ─── Single child overview (verified active guardian link required) ───────────
const getMyChildDetails = async (access, studentId) => {
  assertPortalAllowed(access, PERMISSIONS.PARENT_PORTAL_READ);
  const parent = await resolveLinkedParentForUser(access);
  parse(objectIdSchema, studentId);

  const link = await StudentGuardian.findOne({
    parentId: parent._id,
    studentId,
    status: GUARDIAN_LINK_STATUS.ACTIVE,
  })
    .byTenant(access.instituteId)
    .lean();

  if (!link) {
    throw AppError.notFound('Child record not found.');
  }

  const student = await Student.findOne({ _id: studentId, archivedAt: null })
    .byTenant(access.instituteId)
    .select('firstName middleName lastName admissionNumber grade schoolName status admissionDate branchId enrollments')
    .lean();

  if (!student) {
    throw AppError.notFound('Child record not found.');
  }

  const [branch, batches, currentSession, attendanceMap] = await Promise.all([
    Branch.findOne({ _id: student.branchId }).byTenant(access.instituteId).select('name code status').lean(),
    Batch.find({ 'students.studentId': student._id, archivedAt: null, status: 'active' })
      .byTenant(access.instituteId)
      .select('name batchCode description startDate endDate tutors')
      .sort({ startDate: 1, name: 1 })
      .lean(),
    loadCurrentAcademicSession(access.instituteId, [student.branchId]),
    getChildAttendanceSummariesMap(access.instituteId, [student._id]),
  ]);

  const tutorIds = [...new Set(batches.flatMap((b) => (b.tutors || []).map((t) => String(t.tutorId))))];
  const tutors = tutorIds.length
    ? await Tutor.find({ _id: { $in: tutorIds }, archivedAt: null, status: 'active' })
        .byTenant(access.instituteId)
        .select('firstName middleName lastName qualificationSummary specialization expertiseSubjects')
        .lean()
    : [];
  const tutorById = new Map(tutors.map((t) => [String(t._id), tutorSummaryDTO(t)]));

  const batchDTOs = batches.map((batch) => ({
    id: String(batch._id),
    name: batch.name,
    batchCode: batch.batchCode,
    description: batch.description || '',
    startDate: batch.startDate || null,
    endDate: batch.endDate || null,
    tutors: (batch.tutors || [])
      .map((entry) => tutorById.get(String(entry.tutorId)))
      .filter(Boolean),
  }));

  return {
    parent: { id: String(parent._id), fullName: fullNameOf(parent) },
    currentSession,
    child: {
      id: String(student._id),
      admissionNumber: student.admissionNumber,
      firstName: student.firstName,
      middleName: student.middleName || '',
      lastName: student.lastName || '',
      fullName: fullNameOf(student),
      grade: student.grade || '',
      schoolName: student.schoolName || '',
      status: student.status,
      admissionDate: student.admissionDate,
      branch: branch ? { id: String(branch._id), name: branch.name, code: branch.code, status: branch.status } : null,
      relationship: {
        id: String(link._id),
        relationshipType: link.relationshipType,
        isPrimary: !!link.isPrimary,
        isEmergencyContact: !!link.isEmergencyContact,
      },
      enrollments: (student.enrollments || []).map((e) => ({
        startedAt: e.startedAt,
        endedAt: e.endedAt || null,
        endReason: e.endReason || null,
      })),
    },
    batches: batchDTOs,
    attendanceSummary: attendanceMap.get(String(student._id)) || null,
    modulesStatus: FUTURE_MODULES_STATUS,
  };
};

module.exports = {
  FUTURE_MODULES_STATUS,
  getMyPortalProfile,
  updateMyPortalProfile,
  getMyChildren,
  getMyChildDetails,
};
