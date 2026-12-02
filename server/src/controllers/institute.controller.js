// server/src/controllers/institute.controller.js
// Institute CRUD REST API controller
// Who may call which handler is decided in routes/institute.routes.js (instituteAccess.middleware.js).

const instituteService = require('../services/institute.service');
const { isPlatformAdmin } = require('../middleware/instituteAccess.middleware');

// Fields only a platform administrator may change: they describe the commercial relationship, not the
// institute's own profile.
const PLATFORM_ONLY_FIELDS = ['status', 'subscriptionPlan'];
const PLATFORM_ONLY_SETTINGS = ['maxBranches', 'maxStudents', 'storageQuotaBytes'];

// Nested sections are merged key-by-key. `$set: { settings: {...} }` would REPLACE the whole sub-document,
// so a partial update would silently reset every sibling (including the platform-controlled limits).
const NESTED_SECTIONS = ['contact', 'address', 'branding', 'settings'];
const SAFE_KEY = /^[A-Za-z][A-Za-z0-9]*$/;

const flattenSection = (section, value) => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const flat = {};
  for (const [key, inner] of Object.entries(value)) {
    if (!SAFE_KEY.test(key)) return null;
    flat[`${section}.${key}`] = inner;
  }
  return flat;
};

/**
 * POST /api/institutes
 * Create a new institute (platform administrators only).
 * Self-service onboarding goes through POST /api/auth/signup, which creates the owner too.
 */
const createInstitute = async (req, res, next) => {
  try {
    const { name, legalName, slug, contact, address, branding, settings, subscriptionPlan } = req.body;

    if (!name || !slug) {
      return res.status(400).json({ success: false, message: 'name and slug are required.' });
    }

    const institute = await instituteService.createInstitute({
      name, legalName, slug, contact, address, branding, settings, subscriptionPlan,
      createdBy: req.user?._id || null,
    });

    res.status(201).json({ success: true, message: 'Institute created.', data: { institute } });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/institutes
 * List institutes (paginated, platform administrators only)
 */
const listInstitutes = async (req, res, next) => {
  try {
    const { status, subscriptionPlan, page, limit } = req.query;
    const result = await instituteService.listInstitutes(
      { status, subscriptionPlan },
      { page, limit }
    );
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/institutes/:id
 * Get a single institute by ID
 */
const getInstitute = async (req, res, next) => {
  try {
    const institute = await instituteService.findInstituteById(req.params.id);
    if (!institute) {
      return res.status(404).json({ success: false, message: 'Institute not found.' });
    }
    res.status(200).json({ success: true, data: { institute } });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/institutes/:id
 * Update an institute. Owners can edit the institute's profile; status, plan and plan limits are
 * platform-administrator only (rejected with 400, never silently ignored).
 */
const updateInstitute = async (req, res, next) => {
  try {
    const body = req.body || {};
    const platformAdmin = isPlatformAdmin(req.user);

    if (!platformAdmin) {
      const blocked = [
        ...PLATFORM_ONLY_FIELDS.filter((field) => body[field] !== undefined),
        ...PLATFORM_ONLY_SETTINGS
          .filter((field) => body.settings?.[field] !== undefined)
          .map((field) => `settings.${field}`),
      ];
      if (blocked.length > 0) {
        return res.status(400).json({
          success: false,
          message: `${blocked.join(', ')} can only be changed by a platform administrator.`,
        });
      }
    }

    const updateData = {};
    ['name', 'legalName'].forEach((field) => {
      if (body[field] !== undefined) updateData[field] = body[field];
    });
    for (const section of NESTED_SECTIONS) {
      if (body[section] === undefined) continue;
      const flat = flattenSection(section, body[section]);
      if (!flat) {
        return res.status(400).json({ success: false, message: `${section} must be an object.` });
      }
      Object.assign(updateData, flat);
    }
    if (platformAdmin) {
      PLATFORM_ONLY_FIELDS.forEach((field) => {
        if (body[field] !== undefined) updateData[field] = body[field];
      });
    }
    updateData.updatedBy = req.user?._id || null;

    const institute = await instituteService.updateInstitute(req.params.id, updateData);
    if (!institute) {
      return res.status(404).json({ success: false, message: 'Institute not found.' });
    }
    res.status(200).json({ success: true, message: 'Institute updated.', data: { institute } });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/institutes/:id
 * Soft-delete (archive) an institute
 */
const archiveInstitute = async (req, res, next) => {
  try {
    const institute = await instituteService.archiveInstitute(req.params.id, req.user?._id);
    if (!institute) {
      return res.status(404).json({ success: false, message: 'Institute not found.' });
    }
    res.status(200).json({ success: true, message: 'Institute archived.', data: { institute } });
  } catch (error) {
    next(error);
  }
};

module.exports = { createInstitute, listInstitutes, getInstitute, updateInstitute, archiveInstitute };
