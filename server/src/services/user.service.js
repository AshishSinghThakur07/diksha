// server/src/services/user.service.js
// Business logic for User operations — always enforces tenant isolation (`instituteId`) on every lookup and write.

const mongoose = require('mongoose');
const User = require('../models/User');
const Parent = require('../models/Parent');
const Tutor = require('../models/Tutor');
const Student = require('../models/Student');
const AppError = require('../utils/AppError');
const { STATUS, ROLES } = require('../utils/schema/baseSchema');
const { PERMISSIONS } = require('../authorization/permissions');
const { toCanonicalRole } = require('../authorization/roles');
const { decide } = require('../authorization/accessContext');
const { assertCapacity, contextFor, getLimit, planLimitError } = require('../subscription/gating');
const { getUsage } = require('../subscription/usage');
const {
  parse,
  objectIdSchema,
  PROVISIONABLE_ROLES,
  createUserSchema,
  updateUserSchema,
  changeUserStatusSchema,
  listUsersQuerySchema,
  linkStudentSchema,
  unlinkStudentSchema,
} = require('../validators/user.validator');

const PROTECTED_ROLES = new Set([ROLES.SUPER_ADMIN, ROLES.OWNER]);
const ACTIVE_ADMIN_STATUSES = new Set([STATUS.ACTIVE, STATUS.SUSPENDED, STATUS.PENDING]);

const SORTS = Object.freeze({
  name:         { fullName: 1, _id: 1 },
  '-name':      { fullName: -1, _id: -1 },
  role:         { role: 1, fullName: 1 },
  createdAt:    { createdAt: 1, _id: 1 },
  '-createdAt': { createdAt: -1, _id: -1 },
});

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const assertInstituteId = (instituteId) => {
  if (!instituteId || !mongoose.isValidObjectId(instituteId)) {
    throw AppError.badRequest('A valid institute ID is required for user operations.', { code: 'INVALID_INSTITUTE_ID' });
  }
};

const assertValidId = (id, label = 'User ID') => {
  if (!id || !mongoose.isValidObjectId(id)) {
    throw AppError.badRequest(`Invalid ${label}.`, { code: 'VALIDATION_ERROR' });
  }
};

const assertAllowed = (access, permission) => {
  if (!decide(access, permission).allowed) throw AppError.forbidden();
};

const toUserDTO = (user) => ({
  id: String(user._id),
  fullName: user.fullName,
  email: user.email || '',
  phone: user.phone || '',
  role: user.role,
  canonicalRole: toCanonicalRole(user.role),
  status: user.status,
  instituteId: String(user.instituteId),
  linkedStudentId: user.linkedStudentId ? String(user.linkedStudentId) : null,
  preferredLanguage: user.profile?.preferredLanguage || 'en',
  isEmailVerified: !!user.isEmailVerified,
  isPhoneVerified: !!user.isPhoneVerified,
  lastLoginAt: user.lastLoginAt || null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const mapDuplicateUserError = (err) => {
  if (err && err.code === 11000) {
    const pattern = err.keyPattern || {};
    if (pattern.email !== undefined) {
      return AppError.conflict('An account with this email already exists.', {
        code: 'DUPLICATE_EMAIL',
        errors: { email: 'An account with this email already exists.' },
      });
    }
    if (pattern.phone !== undefined) {
      return AppError.conflict('A user with this phone number already exists in your institute.', {
        code: 'DUPLICATE_PHONE',
        errors: { phone: 'A user with this phone number already exists in your institute.' },
      });
    }
    if (pattern.linkedStudentId !== undefined) {
      return AppError.conflict('This student profile is already linked to another login account.', {
        code: 'STUDENT_ALREADY_LINKED',
      });
    }
    return AppError.conflict('A user with these details already exists.', { code: 'DUPLICATE_USER' });
  }
  return err;
};

const enforceAdminLimitAfterWrite = async (access, rollback) => {
  const limit = getLimit(await contextFor(access), 'admins.max');
  if (limit === null) return;
  const count = await getUsage(access.instituteId, 'admins');
  if (count === null || count > limit) {
    await rollback();
    if (count === null) {
      throw AppError.forbidden('We could not verify your current usage. Please try again later.', { code: 'USAGE_UNKNOWN' });
    }
    throw planLimitError('admins.max', limit, count - 1, 1);
  }
};

// ─── Hardened Low-Level Tenant-Scoped Service Helpers ──────────────────────────

/**
 * Create a new user account (instituteId is required by User schema).
 */
const createUser = async (data) => {
  assertInstituteId(data?.instituteId);
  const user = new User(data);
  return user.save();
};

/**
 * Find user by ID strictly within the specified institute tenant.
 */
const findUserById = async (instituteId, id) => {
  assertInstituteId(instituteId);
  assertValidId(id);
  return User.findOne({ _id: id, instituteId });
};

/**
 * Find user by phone within a specific institute (for login).
 */
const findUserByPhone = async (instituteId, phone) => {
  assertInstituteId(instituteId);
  return User.findOne({ instituteId, phone }).select('+password');
};

/**
 * Find user by email within a specific institute (for login).
 */
const findUserByEmail = async (instituteId, email) => {
  assertInstituteId(instituteId);
  return User.findOne({ instituteId, email: String(email || '').toLowerCase() }).select('+password');
};

/**
 * List users in an institute with optional validated filters & safe regex search.
 */
const listUsers = async (instituteId, filters = {}, pagination = {}) => {
  assertInstituteId(instituteId);
  const { role, status, search } = filters;
  const page  = Math.max(1, parseInt(pagination.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit, 10) || 20));
  const skip  = (page - 1) * limit;

  const query = { instituteId };
  if (typeof role === 'string' && Object.values(ROLES).includes(role)) query.role = role;
  if (typeof status === 'string' && Object.values(STATUS).includes(status)) query.status = status;
  if (typeof search === 'string' && search.trim()) {
    const safePattern = new RegExp(escapeRegex(search.trim().slice(0, 100)), 'i');
    query.$or = [
      { fullName: safePattern },
      { phone:    safePattern },
      { email:    safePattern },
    ];
  }

  const [users, total] = await Promise.all([
    User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(query),
  ]);

  return { users, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Update user profile fields strictly within the specified institute tenant.
 * Never permits overriding instituteId or password reset secrets via raw $set.
 */
const updateUser = async (instituteId, id, data) => {
  assertInstituteId(instituteId);
  assertValidId(id);
  const safeData = { ...data };
  delete safeData._id;
  delete safeData.instituteId;
  delete safeData.passwordResetToken;
  delete safeData.passwordResetExpires;

  return User.findOneAndUpdate(
    { _id: id, instituteId },
    { $set: safeData },
    { new: true, runValidators: true }
  );
};

// ─── Access-Controlled Institute User Management API Services ──────────────────

const listInstituteUsers = async (access, rawQuery = {}) => {
  assertAllowed(access, PERMISSIONS.USER_READ);
  assertInstituteId(access.instituteId);
  const { role, status, search, sort, page, limit } = parse(listUsersQuerySchema, rawQuery);

  const query = {
    instituteId: access.instituteId,
    role: role || { $ne: ROLES.SUPER_ADMIN },
  };
  if (status) query.status = status;
  if (search) {
    const safePattern = new RegExp(escapeRegex(search), 'i');
    query.$or = [
      { fullName: safePattern },
      { email:    safePattern },
      { phone:    safePattern },
    ];
  }

  const skip = (page - 1) * limit;
  const [rows, total] = await Promise.all([
    User.find(query).sort(SORTS[sort] || SORTS['-createdAt']).skip(skip).limit(limit).lean(),
    User.countDocuments(query),
  ]);

  return {
    users: rows.map(toUserDTO),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const getInstituteUser = async (access, userId) => {
  assertAllowed(access, PERMISSIONS.USER_READ);
  assertInstituteId(access.instituteId);
  parse(objectIdSchema, userId);

  const user = await User.findOne({ _id: userId, instituteId: access.instituteId }).lean();
  if (!user || user.role === ROLES.SUPER_ADMIN) {
    throw AppError.notFound('User not found.');
  }
  return toUserDTO(user);
};

const provisionInstituteUser = async (access, rawInput = {}) => {
  assertAllowed(access, PERMISSIONS.USER_CREATE);
  assertInstituteId(access.instituteId);
  const input = parse(createUserSchema, rawInput);

  if (PROTECTED_ROLES.has(input.role) || !PROVISIONABLE_ROLES.includes(input.role)) {
    throw AppError.forbidden('Owner and platform administrator roles cannot be assigned here.', {
      code: 'FORBIDDEN_ROLE',
    });
  }

  // Login resolves by email globally across DIKSHA, so email must be unique globally.
  if (await User.exists({ email: input.email })) {
    throw AppError.conflict('An account with this email already exists.', {
      code: 'DUPLICATE_EMAIL',
      errors: { email: 'An account with this email already exists.' },
    });
  }

  if (input.phone) {
    const phoneInUse = await User.exists({ instituteId: access.instituteId, phone: input.phone });
    if (phoneInUse) {
      throw AppError.conflict('A user with this phone number already exists in your institute.', {
        code: 'DUPLICATE_PHONE',
        errors: { phone: 'A user with this phone number already exists in your institute.' },
      });
    }
  }

  if (input.role === ROLES.ADMIN) {
    await assertCapacity(access, 'admins.max', 1);
  }

  let user;
  try {
    user = new User({
      instituteId: access.instituteId,
      role: input.role,
      fullName: input.fullName,
      email: input.email,
      password: input.password,
      phone: input.phone || '',
      status: STATUS.ACTIVE,
      profile: { preferredLanguage: input.preferredLanguage || 'en' },
      createdBy: access.userId,
    });
    await user.save();

    // Close the global email race between two simultaneous signups/provisions across institutes.
    const emailRaced = await User.findOne({ email: input.email, _id: { $ne: user._id } }).select('_id').lean();
    if (emailRaced) {
      await User.deleteOne({ _id: user._id });
      throw AppError.conflict('An account with this email already exists.', {
        code: 'DUPLICATE_EMAIL',
        errors: { email: 'An account with this email already exists.' },
      });
    }

    if (input.role === ROLES.ADMIN) {
      await enforceAdminLimitAfterWrite(access, () => User.deleteOne({ _id: user._id }));
    }
  } catch (err) {
    throw mapDuplicateUserError(err);
  }

  return toUserDTO(user);
};

const updateInstituteUser = async (access, userId, rawInput = {}) => {
  assertAllowed(access, PERMISSIONS.USER_UPDATE);
  assertInstituteId(access.instituteId);
  parse(objectIdSchema, userId);
  const input = parse(updateUserSchema, rawInput);

  const user = await User.findOne({ _id: userId, instituteId: access.instituteId });
  if (!user || user.role === ROLES.SUPER_ADMIN) {
    throw AppError.notFound('User not found.');
  }

  const isSelf = String(user._id) === String(access.userId);

  if (input.role !== undefined) {
    if (isSelf) {
      throw AppError.forbidden('You cannot modify your own role.', { code: 'SELF_ROLE_MODIFICATION_FORBIDDEN' });
    }
    if (PROTECTED_ROLES.has(user.role)) {
      throw AppError.forbidden('Owner accounts cannot have their role changed.', { code: 'PROTECTED_ROLE' });
    }
    if (PROTECTED_ROLES.has(input.role) || !PROVISIONABLE_ROLES.includes(input.role)) {
      throw AppError.forbidden('Owner and platform administrator roles cannot be assigned here.', {
        code: 'FORBIDDEN_ROLE',
      });
    }

    if (input.role !== user.role) {
      if (user.role === ROLES.PARENT) {
        const linkedParent = await Parent.exists({ linkedUserId: user._id }).byTenant(access.instituteId);
        if (linkedParent) {
          throw AppError.conflict('Unlink this user from the parent profile before changing their role.', {
            code: 'ACCOUNT_LINKED_TO_PROFILE',
          });
        }
      }
      if (user.role === ROLES.TEACHER) {
        const linkedTutor = await Tutor.exists({ linkedUserId: user._id }).byTenant(access.instituteId);
        if (linkedTutor) {
          throw AppError.conflict('Unlink this user from the tutor profile before changing their role.', {
            code: 'ACCOUNT_LINKED_TO_PROFILE',
          });
        }
      }
      if (user.role === ROLES.STUDENT && user.linkedStudentId) {
        throw AppError.conflict('Unlink this user from the student profile before changing their role.', {
          code: 'ACCOUNT_LINKED_TO_PROFILE',
        });
      }
    }
  }

  if (input.phone !== undefined && input.phone !== '' && input.phone !== user.phone) {
    const phoneInUse = await User.exists({
      instituteId: access.instituteId,
      phone: input.phone,
      _id: { $ne: user._id },
    });
    if (phoneInUse) {
      throw AppError.conflict('A user with this phone number already exists in your institute.', {
        code: 'DUPLICATE_PHONE',
        errors: { phone: 'A user with this phone number already exists in your institute.' },
      });
    }
  }

  const promotingToAdmin = input.role === ROLES.ADMIN && user.role !== ROLES.ADMIN && ACTIVE_ADMIN_STATUSES.has(user.status);
  if (promotingToAdmin) {
    await assertCapacity(access, 'admins.max', 1);
  }

  const previousRole = user.role;
  if (input.fullName !== undefined) user.fullName = input.fullName;
  if (input.phone !== undefined) user.phone = input.phone;
  if (input.preferredLanguage !== undefined) user.profile.preferredLanguage = input.preferredLanguage;
  if (input.role !== undefined) user.role = input.role;
  user.updatedBy = access.userId;

  try {
    await user.save();
    if (promotingToAdmin) {
      await enforceAdminLimitAfterWrite(access, () =>
        User.updateOne({ _id: user._id, instituteId: access.instituteId }, { $set: { role: previousRole } })
      );
    }
  } catch (err) {
    throw mapDuplicateUserError(err);
  }

  return toUserDTO(user);
};

const updateInstituteUserStatus = async (access, userId, rawInput = {}) => {
  assertAllowed(access, PERMISSIONS.USER_MANAGE_STATUS);
  assertInstituteId(access.instituteId);
  parse(objectIdSchema, userId);
  const { status } = parse(changeUserStatusSchema, rawInput);

  const user = await User.findOne({ _id: userId, instituteId: access.instituteId });
  if (!user || user.role === ROLES.SUPER_ADMIN) {
    throw AppError.notFound('User not found.');
  }

  if (String(user._id) === String(access.userId)) {
    throw AppError.forbidden('You cannot change your own account status.', { code: 'SELF_STATUS_MODIFICATION_FORBIDDEN' });
  }
  if (PROTECTED_ROLES.has(user.role)) {
    throw AppError.forbidden('Protected owner accounts cannot have their status changed here.', {
      code: 'PROTECTED_ROLE',
    });
  }

  if (user.status === status) return toUserDTO(user);

  const addingActiveAdminSeat =
    user.role === ROLES.ADMIN &&
    !ACTIVE_ADMIN_STATUSES.has(user.status) &&
    ACTIVE_ADMIN_STATUSES.has(status);

  if (addingActiveAdminSeat) {
    await assertCapacity(access, 'admins.max', 1);
  }

  const previousStatus = user.status;
  user.status = status;
  user.updatedBy = access.userId;
  await user.save();

  if (addingActiveAdminSeat) {
    await enforceAdminLimitAfterWrite(access, () =>
      User.updateOne({ _id: user._id, instituteId: access.instituteId }, { $set: { status: previousStatus } })
    );
  }

  return toUserDTO(user);
};

const linkUserToStudent = async (access, userId, rawInput = {}) => {
  assertAllowed(access, PERMISSIONS.USER_UPDATE);
  assertInstituteId(access.instituteId);
  parse(objectIdSchema, userId);
  const { studentId } = parse(linkStudentSchema, rawInput);

  const user = await User.findOne({ _id: userId, instituteId: access.instituteId }).lean();
  if (!user || user.role === ROLES.SUPER_ADMIN) {
    throw AppError.notFound('User not found.');
  }
  if (user.role !== ROLES.STUDENT) {
    throw AppError.badRequest('Only a user account with role "student" can be linked to a student profile.', {
      code: 'INVALID_ACCOUNT_ROLE',
    });
  }
  if (user.status !== STATUS.ACTIVE) {
    throw AppError.conflict('Only an active user account can be linked to a student profile.', {
      code: 'USER_NOT_ACTIVE',
    });
  }
  if (user.linkedStudentId) {
    throw AppError.conflict('This user account is already linked to a student profile. Unlink it first.', {
      code: 'ACCOUNT_ALREADY_LINKED',
    });
  }

  const student = await Student.findOne({ _id: studentId, archivedAt: null })
    .byTenant(access.instituteId)
    .select('_id status')
    .lean();
  if (!student) {
    throw AppError.notFound('Student not found.');
  }
  if (student.status !== 'active') {
    throw AppError.conflict('Only an active student profile can be linked to a login account.', {
      code: 'STUDENT_NOT_ACTIVE',
    });
  }

  const existingLink = await User.exists({
    instituteId: access.instituteId,
    linkedStudentId: student._id,
  });
  if (existingLink) {
    throw AppError.conflict('This student profile is already linked to another login account.', {
      code: 'STUDENT_ALREADY_LINKED',
    });
  }

  let updated;
  try {
    updated = await User.findOneAndUpdate(
      { _id: user._id, instituteId: access.instituteId, role: ROLES.STUDENT, linkedStudentId: null },
      { $set: { linkedStudentId: student._id } },
      { new: true, runValidators: true }
    ).lean();
  } catch (err) {
    throw mapDuplicateUserError(err);
  }
  if (!updated) {
    throw AppError.conflict('This user account changed concurrently. Reload and try again.', {
      code: 'STALE_USER',
    });
  }

  return toUserDTO(updated);
};

const unlinkUserFromStudent = async (access, userId, rawInput = {}) => {
  assertAllowed(access, PERMISSIONS.USER_UPDATE);
  assertInstituteId(access.instituteId);
  parse(objectIdSchema, userId);
  parse(unlinkStudentSchema, rawInput);

  const user = await User.findOne({ _id: userId, instituteId: access.instituteId }).lean();
  if (!user || user.role === ROLES.SUPER_ADMIN) {
    throw AppError.notFound('User not found.');
  }
  if (user.role !== ROLES.STUDENT) {
    throw AppError.badRequest('Only a user account with role "student" can be unlinked from a student profile.', {
      code: 'INVALID_ACCOUNT_ROLE',
    });
  }
  if (!user.linkedStudentId) {
    throw AppError.conflict('This user account is not linked to any student profile.', {
      code: 'ACCOUNT_NOT_LINKED',
    });
  }

  const updated = await User.findOneAndUpdate(
    { _id: user._id, instituteId: access.instituteId, role: ROLES.STUDENT, linkedStudentId: user.linkedStudentId },
    { $set: { linkedStudentId: null } },
    { new: true }
  ).lean();
  if (!updated) {
    throw AppError.conflict('This user account changed concurrently. Reload and try again.', {
      code: 'STALE_USER',
    });
  }

  return toUserDTO(updated);
};

module.exports = {
  createUser,
  findUserById,
  findUserByPhone,
  findUserByEmail,
  listUsers,
  updateUser,
  toUserDTO,
  listInstituteUsers,
  getInstituteUser,
  provisionInstituteUser,
  updateInstituteUser,
  updateInstituteUserStatus,
  linkUserToStudent,
  unlinkUserFromStudent,
};
