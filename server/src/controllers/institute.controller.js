// server/src/controllers/institute.controller.js
// Institute CRUD REST API controller

const instituteService = require('../services/institute.service');

/**
 * POST /api/institutes
 * Create a new institute (platform admin use)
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
 * List institutes (paginated)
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
 * Update an institute
 */
const updateInstitute = async (req, res, next) => {
  try {
    const allowed = ['name', 'legalName', 'contact', 'address', 'branding', 'settings', 'subscriptionPlan', 'status'];
    const updateData = {};
    allowed.forEach((field) => {
      if (req.body[field] !== undefined) updateData[field] = req.body[field];
    });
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
    const institute = await instituteService.archiveInstitute(req.params.id);
    if (!institute) {
      return res.status(404).json({ success: false, message: 'Institute not found.' });
    }
    res.status(200).json({ success: true, message: 'Institute archived.', data: { institute } });
  } catch (error) {
    next(error);
  }
};

module.exports = { createInstitute, listInstitutes, getInstitute, updateInstitute, archiveInstitute };
