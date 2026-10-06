// server/src/controllers/auth.controller.js
// Authentication controller — signup, login, logout, me, forgotPassword, resetPassword

const User = require('../models/User');
const { generateToken, setTokenCookie, clearTokenCookie } = require('../utils/jwt');
const { generateResetToken } = require('../utils/crypto');

// Generic error messages to prevent user enumeration
const GENERIC_AUTH_ERROR = 'Invalid credentials. Please check your email and password.';
const GENERIC_RESET_ERROR = 'If this email exists, a password reset link has been sent.';

/**
 * POST /api/auth/signup
 * Register a new user
 */
const signup = async (req, res, next) => {
  try {
    const { fullName, email, password, phone, preferredLanguage } = req.body;

    // Validate required fields
    if (!fullName || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, and password are required.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
    }

    // Check if user already exists (anti-enumeration: same message either way for login)
    const existingUser = await User.findOne({ email: email.toLowerCase().trim() });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
    }

    // Create user (password hashed by pre-save hook in User model)
    const user = await User.create({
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
        user: {
          id: user._id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          preferredLanguage: user.preferredLanguage,
          avatarUrl: user.avatarUrl,
          isEmailVerified: user.isEmailVerified,
          createdAt: user.createdAt,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/auth/login
 * Login with email and password
 */
const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    // Find user with password field (select: false by default)
    const user = await User.findOne({ email: email.toLowerCase().trim() }).select('+password');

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

    // Generate token and set cookie
    const token = generateToken(user._id.toString());
    setTokenCookie(res, token);

    res.status(200).json({
      success: true,
      message: 'Logged in successfully.',
      data: {
        user: {
          id: user._id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          preferredLanguage: user.preferredLanguage,
          avatarUrl: user.avatarUrl,
          isEmailVerified: user.isEmailVerified,
          role: user.role,
          instituteId: user.instituteId,
          createdAt: user.createdAt,
        },
      },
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

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: user._id,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone,
          preferredLanguage: user.preferredLanguage,
          avatarUrl: user.avatarUrl,
          isEmailVerified: user.isEmailVerified,
          role: user.role,
          instituteId: user.instituteId,
          createdAt: user.createdAt,
          updatedAt: user.updatedAt,
        },
      },
    });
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
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }

    // Anti-enumeration: always return the same message
    const user = await User.findOne({ email: email.toLowerCase().trim() });

    if (user) {
      const { rawToken, hashedToken } = await generateResetToken();
      const expiresAt = new Date(
        Date.now() + (parseInt(process.env.RESET_TOKEN_EXPIRY_MINUTES) || 60) * 60 * 1000
      );

      user.passwordResetToken = hashedToken;
      user.passwordResetExpires = expiresAt;
      await user.save({ validateBeforeSave: false });

      // TODO: In production, send email with rawToken
      // For now, log it in development only
      if (process.env.NODE_ENV === 'development') {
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
    const { token, password } = req.body;

    if (!token || !password) {
      return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long.' });
    }

    // Find users with non-expired reset tokens
    const users = await User.find({
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');

    // Find the matching user by verifying the token
    let matchedUser = null;
    for (const user of users) {
      if (user.passwordResetToken) {
        const { verifyResetToken: verify } = require('../utils/crypto');
        const isValid = await verify(token, user.passwordResetToken);
        if (isValid) {
          matchedUser = user;
          break;
        }
      }
    }

    if (!matchedUser) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    // Update password and clear reset token fields
    matchedUser.password = password;
    matchedUser.passwordResetToken = undefined;
    matchedUser.passwordResetExpires = undefined;
    await matchedUser.save();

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
