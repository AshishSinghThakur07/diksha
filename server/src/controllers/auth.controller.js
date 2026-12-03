// server/src/controllers/auth.controller.js
// Authentication controller — signup, login, logout, me, forgotPassword, resetPassword

const User = require('../models/User');
const { generateToken, setTokenCookie, clearTokenCookie } = require('../utils/jwt');
const { generateResetToken, hashResetToken } = require('../utils/crypto');
const { serializeUser, serializeInstitute } = require('../utils/serializers');
const { isString, isNonEmptyString } = require('../utils/validation');
const { registerInstituteWithOwner } = require('../services/onboarding.service');
const { checkInstituteAccess } = require('../middleware/auth.middleware');
const AppError = require('../utils/AppError');
const recoveryEmail = require('../services/passwordRecoveryEmail');
const { event } = require('../utils/operationalLog');

// Generic error messages to prevent user enumeration
const GENERIC_AUTH_ERROR = 'Invalid credentials. Please check your email and password.';
const GENERIC_RESET_ERROR = 'If this email exists, a password reset link has been sent.';

const SUPPORTED_LANGUAGES = ['en', 'hi'];

// Identity is decided by the server. A client that tries to choose its tenant or privilege is
// rejected loudly rather than silently ignored, so it cannot believe it joined an existing institute.
const FORBIDDEN_SIGNUP_FIELDS = ['role', 'instituteId'];

const workspaceFilter = (req) => req.customDomain ? { instituteId: req.customDomain.instituteId } : {};

/**
 * POST /api/auth/signup
 * Institute onboarding: creates a NEW institute and its owner together, then signs the owner in.
 * Body: { instituteName, fullName, email, password, phone?, preferredLanguage? }
 */
const signup = async (req, res, next) => {
  try {
    if (req.customDomain) throw AppError.forbidden('Use the main DIKSHA site to register an institute.');
    const body = req.body || {};
    const { instituteName, fullName, email, password, phone, preferredLanguage } = body;

    const forbidden = FORBIDDEN_SIGNUP_FIELDS.filter((field) => body[field] !== undefined);
    if (forbidden.length > 0) {
      return res.status(400).json({
        success: false,
        message: 'Role and institute are assigned by the server and cannot be set during signup.',
      });
    }

    if (
      !isNonEmptyString(instituteName) ||
      !isNonEmptyString(fullName) ||
      !isNonEmptyString(email) ||
      !isNonEmptyString(password)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Institute name, full name, email, and password are required.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }
    if (Buffer.byteLength(password) > 72) throw AppError.badRequest('Use a password of at most 72 UTF-8 bytes.');

    if (phone !== undefined && !isString(phone)) {
      return res.status(400).json({ success: false, message: 'Phone must be a string.' });
    }

    if (preferredLanguage !== undefined && !SUPPORTED_LANGUAGES.includes(preferredLanguage)) {
      return res.status(400).json({
        success: false,
        message: 'Preferred language must be "en" or "hi".',
      });
    }

    // Creates the institute + owner (password hashed by the User model's pre-save hook)
    const { institute, user } = await registerInstituteWithOwner({
      instituteName: instituteName.trim(),
      fullName: fullName.trim(),
      email: email.toLowerCase().trim(),
      password,
      phone: phone ? phone.trim() : '',
      preferredLanguage: preferredLanguage || 'en',
    });

    // Generate token and set cookie
    const token = generateToken(user._id.toString());
    setTokenCookie(res, token);

    res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      data: {
        user: serializeUser(user),
        institute: serializeInstitute(institute),
      },
    });
  } catch (error) {
    // AppError (field errors, 409 duplicate email…) is rendered by the global error handler.
    next(error);
  }
};

/**
 * POST /api/auth/login
 * Login with email and password
 */
const login = async (req, res, next) => {
  try {
    const startedAt = Date.now();
    const { email, password } = req.body || {};

    if (!isNonEmptyString(email) || !isNonEmptyString(password)) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    // Find user with password field (select: false by default)
    if (req.customDomain && !req.customDomain.ready) {
      return res.status(401).json({ success: false, message: GENERIC_AUTH_ERROR });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim(), ...workspaceFilter(req) }).select('+password');

    if (!user) {
      return res.status(401).json({ success: false, message: GENERIC_AUTH_ERROR });
    }

    if (!user.isActive) {
      return res.status(401).json({ success: false, message: 'Your account has been deactivated.' });
    }

    // Compare password
    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: GENERIC_AUTH_ERROR });
    }

    await checkInstituteAccess(req, user);
    // Generate token and set cookie
    const token = generateToken(user._id.toString(), startedAt);
    setTokenCookie(res, token);

    res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      data: { user: serializeUser(user) },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/logout
 * Clear authentication cookie
 */
const logout = (req, res) => {
  clearTokenCookie(res);
  res.status(200).json({ success: true, message: 'Logged out successfully.' });
};

/**
 * GET /api/auth/me
 * Get current authenticated user
 */
const me = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    res.status(200).json({ success: true, data: { user: serializeUser(user) } });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/forgot-password
 * Generate password reset token
 */
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body || {};

    if (!isNonEmptyString(email)) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }
    const emailConfigured = recoveryEmail.configured();
    if (process.env.NODE_ENV === 'production' && !emailConfigured) {
      throw new AppError(503, 'Password recovery is unavailable. Contact your institute administrator.', { code: 'RECOVERY_UNAVAILABLE' });
    }

    // Anti-enumeration: always return the same message
    const user = req.customDomain && !req.customDomain.ready
      ? null : await User.findOne({ email: email.toLowerCase().trim(), ...workspaceFilter(req) });

    if (user) {
      // Only the digest is stored; the raw token exists only in the (future) email.
      const { rawToken, hashedToken } = generateResetToken();
      const expiresAt = new Date(
        Date.now() + (parseInt(process.env.RESET_TOKEN_EXPIRY_MINUTES) || 60) * 60 * 1000
      );

      user.passwordResetToken = hashedToken;
      user.passwordResetExpires = expiresAt;
      await user.save({ validateBeforeSave: false });

      if (emailConfigured) {
        const origin = req.customDomain?.ready ? `https://${req.customDomain.hostname}` : process.env.CLIENT_URL;
        try {
          await recoveryEmail.deliver({ email: user.email, origin, token: rawToken });
        } catch {
          event('warn', 'auth.recovery_delivery_failed');
        }
      } else if (process.env.NODE_ENV === 'development') {
        console.log(`[DEV] Password reset token for ${email}: ${rawToken}`);
      }
    }

    // Always return same response (anti-enumeration)
    res.status(200).json({ success: true, message: GENERIC_RESET_ERROR });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/reset-password
 * Reset password using token
 */
const resetPassword = async (req, res, next) => {
  try {
    const { token, password } = req.body || {};

    if (!isNonEmptyString(token) || !isNonEmptyString(password)) {
      return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }
    if (Buffer.byteLength(password) > 72) throw AppError.badRequest('Use a password of at most 72 UTF-8 bytes.');

    const matchedUser = req.customDomain && !req.customDomain.ready ? null : await User.db.transactionForCollection('users', async () => {
      const user = await User.findOneAndUpdate({
        ...workspaceFilter(req), passwordResetToken: hashResetToken(token), passwordResetExpires: { $gt: new Date() },
      }, { $unset: { passwordResetToken: 1, passwordResetExpires: 1 } }, { new: true });
      if (!user) return null;
      user.password = password;
      await user.save();
      return user;
    });

    if (!matchedUser) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    // Clear any existing auth cookie
    clearTokenCookie(res);

    res.status(200).json({
      success: true,
      message: 'Password has been reset successfully. Please log in with your new password.',
    });
  } catch (error) {
    next(error);
  }
};

module.exports = { signup, login, logout, me, forgotPassword, resetPassword };
