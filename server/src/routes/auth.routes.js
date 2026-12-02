// server/src/routes/auth.routes.js
// Authentication routes

const express = require('express');
const router = express.Router();
const { signup, login, logout, me, forgotPassword, resetPassword } = require('../controllers/auth.controller');
const { protect, protectLogout } = require('../middleware/auth.middleware');

// Public routes
router.post('/signup', signup);
router.post('/login', login);
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

// Protected routes (require valid JWT)
router.post('/logout', protectLogout, logout);
router.get('/me', protect, me);

module.exports = router;
