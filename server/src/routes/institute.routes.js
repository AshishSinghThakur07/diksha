// server/src/routes/institute.routes.js
// Institute REST API routes

const express = require('express');
const router  = express.Router();
const { protect } = require('../middleware/auth.middleware');
const {
  createInstitute,
  listInstitutes,
  getInstitute,
  updateInstitute,
  archiveInstitute,
} = require('../controllers/institute.controller');

// All routes require authentication for now
// Role-based authorization will be added in Module 05
router.use(protect);

router.post('/',         createInstitute);
router.get('/',          listInstitutes);
router.get('/:id',       getInstitute);
router.put('/:id',       updateInstitute);
router.delete('/:id',    archiveInstitute);

module.exports = router;
