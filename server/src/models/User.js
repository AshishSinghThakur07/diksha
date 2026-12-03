// server/src/models/User.js
// DIKSHA User — supports all roles within an institute

const mongoose = require('mongoose');
const bcrypt   = require('bcryptjs');
const { STATUS, ROLES, auditFields, phoneValidator } = require('../utils/schema/baseSchema');

// ─── Profile Sub-Schema ────────────────────────────────────────────────────────
const profileSchema = new mongoose.Schema(
  {
    avatarUrl:         { type: String, trim: true, default: '' },
    dateOfBirth:       { type: Date, default: null },
    gender:            { type: String, enum: ['male', 'female', 'other', ''], default: '' },
    preferredLanguage: { type: String, enum: ['en', 'hi'], default: 'en' },
    address: {
      line1:   { type: String, trim: true, default: '' },
      city:    { type: String, trim: true, default: '' },
      state:   { type: String, trim: true, default: '' },
      pincode: { type: String, trim: true, default: '' },
    },
  },
  { _id: false }
);

// ─── User Schema ───────────────────────────────────────────────────────────────
const userSchema = new mongoose.Schema(
  {
    // ── Tenant relationship (multi-tenant isolation) ───────────────────────────
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      index: true,
    },

    // ── Role ──────────────────────────────────────────────────────────────────
    role: {
      type: String,
      enum: {
        values: Object.values(ROLES),
        message: '"{VALUE}" is not a valid role. Allowed: super_admin, owner, admin, teacher, student, parent.',
      },
      required: [true, 'Role is required'],
    },

    // ── Identity ──────────────────────────────────────────────────────────────
    fullName: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters'],
      maxlength: [100, 'Full name cannot exceed 100 characters'],
    },
    phone: {
      type: String,
      trim: true,
      validate: phoneValidator,
      default: '',
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: '',
      match: [/^\S+@\S+\.\S+$/, 'Please enter a valid email address'],
    },

    // ── Authentication ─────────────────────────────────────────────────────────
    password: {
      type: String,
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // Never returned in queries by default
    },
    isEmailVerified: { type: Boolean, default: false },
    isPhoneVerified: { type: Boolean, default: false },
    passwordResetToken:   { type: String, select: false, default: undefined },
    passwordResetExpires: { type: Date,   select: false, default: undefined },
    passwordChangedAt: { type: Date, default: undefined },
    lastLoginAt: { type: Date, default: null },

    // ── Status & Profile ──────────────────────────────────────────────────────
    status:  { type: String, enum: Object.values(STATUS), default: STATUS.ACTIVE },
    profile: { type: profileSchema, default: () => ({}) },

    // ── Parent & Student linkage ──────────────────────────────────────────────
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    linkedStudentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      default: null,
    },

    // ── Audit ─────────────────────────────────────────────────────────────────
    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'users',
  }
);

// ─── Indexes ───────────────────────────────────────────────────────────────────
// Phone unique per institute (not globally — same phone can exist across institutes)
userSchema.index(
  { instituteId: 1, phone: 1 },
  // `$gt: ''` = "non-empty string". MongoDB rejects `$ne` in a partial filter and rejects `sparse` + `partialFilterExpression` together.
  { unique: true, partialFilterExpression: { phone: { $gt: '' } }, name: 'idx_user_institute_phone_unique' }
);
// Email unique per institute
userSchema.index(
  { instituteId: 1, email: 1 },
  { unique: true, partialFilterExpression: { email: { $gt: '' } }, name: 'idx_user_institute_email_unique' }
);
userSchema.index({ instituteId: 1, role: 1 },   { name: 'idx_user_institute_role' });
userSchema.index({ instituteId: 1, status: 1 },  { name: 'idx_user_institute_status' });
// Login / signup / forgot-password resolve an account by email alone (no tenant yet).
userSchema.index({ email: 1 }, { name: 'idx_user_email_lookup' });
// Password reset finds the user by the token's SHA-256 digest. Sparse: only users with a pending reset.
userSchema.index({ passwordResetToken: 1 }, { sparse: true, name: 'idx_user_password_reset_token' });
// One login user per student profile per institute.
userSchema.index(
  { instituteId: 1, linkedStudentId: 1 },
  { unique: true, partialFilterExpression: { linkedStudentId: { $type: 'objectId' } }, name: 'idx_user_institute_linked_student_unique' }
);

// ─── Pre-save: hash password ───────────────────────────────────────────────────
userSchema.pre('save', async function (next) {
  if (!this.isModified('password') || !this.password) return next();
  if (!this.isNew) this.passwordChangedAt = new Date();
  const salt = await bcrypt.genSalt(12);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

// ─── Instance: compare password ───────────────────────────────────────────────
userSchema.methods.comparePassword = async function (candidate) {
  if (!this.password) return false;
  return bcrypt.compare(candidate, this.password);
};

// ─── Instance: safe user object (no password) ─────────────────────────────────
userSchema.methods.toSafeObject = function () {
  const obj = this.toObject({ virtuals: true });
  delete obj.password;
  delete obj.passwordResetToken;
  delete obj.passwordResetExpires;
  delete obj.passwordChangedAt;
  return obj;
};

// ─── Virtual: isActive ────────────────────────────────────────────────────────
userSchema.virtual('isActive').get(function () {
  return this.status === STATUS.ACTIVE;
});

const User = mongoose.model('User', userSchema);

module.exports = User;
module.exports.ROLES = ROLES;
