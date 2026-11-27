// server/src/routes/submission.routes.js
// Authenticated, tenant-isolated REST routes for Assignment Submissions (/api/submissions, Module 24).

const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { resolveAccess, requirePermission } = require('../middleware/access.middleware');
const { PERMISSIONS } = require('../authorization/permissions');
const noStore = require('../middleware/noStore');
const subCtrl = require('../controllers/assignmentSubmission.controller');

const router = express.Router();

router.use(noStore, protect, resolveAccess);

router.patch('/:id', requirePermission(PERMISSIONS.ASSIGNMENT_SUBMIT), subCtrl.resubmitAssignment);

module.exports = router;
