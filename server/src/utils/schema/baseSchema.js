// server/src/utils/schema/baseSchema.js
// Reusable Mongoose schema patterns and conventions for DIKSHA

const mongoose = require('mongoose');

/**
 * DIKSHA STATUS VALUES
 * Controlled vocabulary — use these enums across all models
 */
const STATUS = Object.freeze({
  ACTIVE:    'active',
  INACTIVE:  'inactive',
  SUSPENDED: 'suspended',
  ARCHIVED:  'archived',
  PENDING:   'pending',
});

/**
 * DIKSHA ROLES
 * Unified role vocabulary for the platform
 */
const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  OWNER:   'owner',
  ADMIN:   'admin',
  TEACHER: 'teacher',
  STUDENT: 'student',
  PARENT:  'parent',
});

/**
 * auditFields
 * Standard createdBy / updatedBy audit trail fields.
 * Mix into schemas that require audit tracking.
 */
const auditFields = {
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
};

/**
 * slugValidator
 * Validates URL-safe slugs: lowercase letters, numbers, hyphens only.
 */
const slugValidator = {
  validator: (v) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v),
  message: (props) => `"${props.value}" is not a valid slug. Use lowercase letters, numbers, and hyphens only.`,
};

/**
 * phoneValidator
 * Basic 10-digit Indian phone number validator.
 */
const phoneValidator = {
  validator: (v) => !v || /^[6-9]\d{9}$/.test(v),
  message: (props) => `"${props.value}" is not a valid 10-digit Indian phone number.`,
};

/**
 * emailValidator
 * Optional e-mail (empty is allowed): basic shape, at most 254 characters.
 */
const emailValidator = {
  validator: (v) => !v || (v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)),
  message: () => 'Enter a valid email address.',
};

module.exports = {
  STATUS,
  ROLES,
  auditFields,
  slugValidator,
  phoneValidator,
  emailValidator,
};
