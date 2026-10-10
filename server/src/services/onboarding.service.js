// server/src/services/onboarding.service.js
// Institute onboarding: a new coaching business signs up and becomes the owner of a brand-new tenant.
// Route → Controller → Service → Model → MongoDB
//
// Why this is the ONLY self-service signup path:
//   `User` is tenant-bound (`instituteId` + `role` are required), so an account has to be created
//   together with its institute. Joining an EXISTING institute is never self-service — that needs an
//   admin-created account or an invite, otherwise anyone could pick their own tenant and role.
//   Therefore `role` and `instituteId` are decided here, on the server, and are never read from the client.
//
// Atomicity: the two documents are written one after the other and the first is compensated
// (deleted) if the second fails. This works on a standalone MongoDB; it is not a multi-document
// transaction, so a process crash between the two writes (or a failed rollback, which is logged)
// can leave an owner-less institute behind. It has no users, so it is inert and safe to delete;
// see docs/modules/module-03/mern-authentication.md for how to find them.

const crypto = require('crypto');
const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/schema/baseSchema');

const MAX_SLUG_ATTEMPTS = 5;
const MAX_SLUG_BASE_LENGTH = 60;

/**
 * Lower-case URL slug from an institute name. Non-latin names (e.g. Devanagari) have no ASCII
 * characters left after normalisation, so they fall back to a neutral base; uniqueness is handled
 * separately by the caller.
 */
const slugify = (name) => {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // strip accents
    .toLowerCase()
    .replace(/['’]/g, '') // "Père's" → "peres", not "pere-s"
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_BASE_LENGTH)
    .replace(/-+$/g, '');
  return slug || 'institute';
};

const randomSuffix = () => crypto.randomBytes(3).toString('hex');

/** Run a document's schema validation without touching the database. Returns { field: message }. */
const validationErrors = async (doc, renames = {}) => {
  try {
    await doc.validate();
    return {};
  } catch (err) {
    if (err.name !== 'ValidationError') throw err;
    const errors = {};
    for (const [path, detail] of Object.entries(err.errors)) {
      errors[renames[path] || path] = detail.message;
    }
    return errors;
  }
};

/** Create the institute, retrying with a random suffix if the slug is already taken. */
const createInstituteWithUniqueSlug = async ({ name, createdBy }) => {
  const base = slugify(name);
  for (let attempt = 0; attempt < MAX_SLUG_ATTEMPTS; attempt += 1) {
    const slug = attempt === 0 ? base : `${base}-${randomSuffix()}`;
    try {
      return await Institute.create({ name, slug, createdBy });
    } catch (err) {
      const slugTaken = err.code === 11000 && (err.keyPattern?.slug || /slug/.test(err.message));
      if (!slugTaken) throw err;
    }
  }
  throw new AppError(503, 'Could not reserve a unique institute address. Please try again.');
};

/**
 * Register a new institute together with its owner.
 *
 * @param {Object} input - already type-checked by the controller
 * @param {string} input.instituteName
 * @param {string} input.fullName
 * @param {string} input.email
 * @param {string} input.password
 * @param {string} [input.phone]
 * @param {string} [input.preferredLanguage]
 * @returns {Promise<{ institute: Institute, user: User }>}
 * @throws {AppError} 400 field errors · 409 email already registered · 503 no free slug
 */
const registerInstituteWithOwner = async ({
  instituteName,
  fullName,
  email,
  password,
  phone = '',
  preferredLanguage = 'en',
}) => {
  // Login resolves an account by email alone, so an email must belong to exactly one account.
  // (The DB only enforces email uniqueness per institute — see docs/database/indexes.md.)
  if (await User.exists({ email })) {
    throw AppError.conflict('An account with this email already exists.');
  }

  // 1. Validate BOTH documents up front, so ordinary input mistakes never create anything.
  const userId = new mongoose.Types.ObjectId();
  const buildUser = (instituteId) =>
    new User({
      _id: userId,
      instituteId,
      role: ROLES.OWNER, // decided here — never taken from the request
      fullName,
      email,
      password,
      phone,
      profile: { preferredLanguage },
      createdBy: userId,
    });

  const errors = {
    ...(await validationErrors(new Institute({ name: instituteName, slug: slugify(instituteName) }), {
      name: 'instituteName',
    })),
    ...(await validationErrors(buildUser(new mongoose.Types.ObjectId()), {
      'profile.preferredLanguage': 'preferredLanguage',
    })),
  };
  if (Object.keys(errors).length > 0) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', { errors });
  }

  // 2. Create the institute, then its owner. Compensate if the owner cannot be written.
  const institute = await createInstituteWithUniqueSlug({ name: instituteName, createdBy: userId });
  try {
    const user = buildUser(institute._id);
    await user.save();

    // Two signups racing with the same email can both pass the check above (each one creates its own
    // institute, so no unique index can catch it). If anyone else holds the email now, back out.
    if (await User.findOne({ email, _id: { $ne: user._id } }).select('_id')) {
      await User.deleteOne({ _id: user._id });
      throw AppError.conflict('An account with this email already exists.');
    }

    return { institute, user };
  } catch (err) {
    try {
      await Institute.deleteOne({ _id: institute._id });
    } catch (rollbackError) {
      // Never mask the original failure; make the orphan discoverable instead.
      console.error(
        `[Onboarding] Rollback failed — owner-less institute ${institute._id} (${institute.slug}) needs manual cleanup:`,
        rollbackError.message
      );
    }
    throw err;
  }
};

module.exports = { registerInstituteWithOwner, slugify };
