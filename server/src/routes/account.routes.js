// server/src/routes/account.routes.js
// Account / profile routes

const express = require('express');
const router = express.Router();
const { getProfile, updateProfile, changePassword } = require('../controllers/account.controller');
const { protect } = require('../middleware/auth.middleware');

// All account routes require authentication
router.use(protect);

router.get('/profile', getProfile);
router.put('/profile', updateProfile);
router.put('/change-password', changePassword);

module.exports = router;
