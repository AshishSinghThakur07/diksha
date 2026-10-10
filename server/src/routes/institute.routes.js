// server/src/routes/institute.routes.js
// Institute REST API routes

const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth.middleware');
const {
  requirePlatformAdmin,
  requireOwnInstitute,
  requireInstituteOwner,
} = require('../middleware/instituteAccess.middleware');
const {
  createInstitute,
  listInstitutes,
  getInstitute,
  updateInstitute,
  archiveInstitute,
} = require('../controllers/institute.controller');

// Authentication is required for everything. Institutes are normally created by self-service
// onboarding (POST /api/auth/signup); these routes are for managing an existing institute.
// Access rules live in instituteAccess.middleware.js; full RBAC arrives with the authorization module.
router.use(protect);

router.post('/',         requirePlatformAdmin, createInstitute);
router.get('/',          requirePlatformAdmin, listInstitutes);
router.get('/:id',       requireOwnInstitute, getInstitute);
router.put('/:id',       requireOwnInstitute, requireInstituteOwner, updateInstitute);
router.delete('/:id',    requireOwnInstitute, requireInstituteOwner, archiveInstitute);

module.exports = router;
