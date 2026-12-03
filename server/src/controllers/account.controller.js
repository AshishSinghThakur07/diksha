// server/src/controllers/account.controller.js
// Account/profile management controller

const User = require('../models/User');
const { serializeUser } = require('../utils/serializers');
const { isString } = require('../utils/validation');
const { generateToken, setTokenCookie } = require('../utils/jwt');

/**
 * GET /api/account/profile
 * Get the current user profile
 */
const getProfile = async (req, res, next) => {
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
 * PUT /api/account/profile
 * Update the current user profile (not password).
 * Only whitelisted fields are read from the body — role, instituteId, status… are never accepted.
 */
const updateProfile = async (req, res, next) => {
  try {
    const { fullName, phone, preferredLanguage, avatarUrl } = req.body || {};

    if ([fullName, phone, preferredLanguage, avatarUrl].some((v) => v !== undefined && !isString(v))) {
      return res.status(400).json({
        success: false,
        message: 'fullName, phone, preferredLanguage and avatarUrl must be strings.',
      });
    }

    // Build update object with only allowed fields.
    // preferredLanguage / avatarUrl live under `profile` in the User schema.
    const updateData = {};
    if (fullName !== undefined) updateData.fullName = fullName.trim();
    if (phone !== undefined) updateData.phone = phone.trim();
    if (preferredLanguage !== undefined) {
      if (!['en', 'hi'].includes(preferredLanguage)) {
        return res.status(400).json({
          success: false,
          message: 'Preferred language must be "en" or "hi".',
        });
      }
      updateData['profile.preferredLanguage'] = preferredLanguage;
    }
    if (avatarUrl !== undefined) updateData['profile.avatarUrl'] = avatarUrl.trim();

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields provided to update.' });
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully.',
      data: { user: serializeUser(user) },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/account/change-password
 * Change password for authenticated user
 */
const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!isString(currentPassword) || !currentPassword || !isString(newPassword) || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Current password and new password are required.',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long.',
      });
    }

    if (Buffer.byteLength(newPassword) > 72) {
      return res.status(400).json({ success: false, message: 'Use a password of at most 72 UTF-8 bytes.' });
    }

    // Load user with password
    const user = await User.findById(req.user._id).select('+password');
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    await user.save();
    setTokenCookie(res, generateToken(String(user._id)));

    res.status(200).json({ success: true, message: 'Password changed successfully.' });
  } catch (error) {
    next(error);
  }
};

module.exports = { getProfile, updateProfile, changePassword };
