const express = require('express');
const authController = require('../controllers/authController');
const { requireAuth, requireGuestOnly } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { uploadAvatarImage } = require('../middleware/upload');
const { verifyCsrfToken } = require('../middleware/csrf');
const {
  registerSchema,
  loginSchema,
  profileUpdateSchema,
  validateBody,
} = require('../middleware/validate');

const router = express.Router();

router.get('/register', requireGuestOnly, authController.renderRegister);
router.post(
  '/register',
  requireGuestOnly,
  authLimiter,
  verifyCsrfToken,
  validateBody(registerSchema, '/register'),
  authController.register
);

router.get('/login', requireGuestOnly, authController.renderLogin);
router.post(
  '/login',
  requireGuestOnly,
  authLimiter,
  verifyCsrfToken,
  validateBody(loginSchema, '/login'),
  authController.login
);

router.post('/logout', requireAuth, verifyCsrfToken, authController.logout);

router.get('/profile', requireAuth, authController.renderProfile);
router.put(
  '/profile',
  requireAuth,
  uploadAvatarImage,
  verifyCsrfToken,
  validateBody(profileUpdateSchema, '/profile'),
  authController.updateProfile
);

router.get('/become-host', authController.renderBecomeHost);
router.post('/become-host', requireAuth, verifyCsrfToken, authController.activateHostRole);

module.exports = router;

