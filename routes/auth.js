const express = require('express');
const authController = require('../controllers/authController');
const { requireAuth, requireGuestOnly } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { uploadAvatarImage, uploadVerificationDocument } = require('../middleware/upload');
const { verifyCsrfToken } = require('../middleware/csrf');
const {
  registerSchema,
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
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

router.get('/verify-email/:token', authController.verifyEmail);
router.post('/resend-verification', requireAuth, verifyCsrfToken, authController.resendVerification);

router.get('/forgot-password', requireGuestOnly, authController.renderForgotPassword);
router.post(
  '/forgot-password',
  requireGuestOnly,
  authLimiter,
  verifyCsrfToken,
  validateBody(forgotPasswordSchema, '/forgot-password'),
  authController.forgotPassword
);

router.get('/reset-password/:token', requireGuestOnly, authController.renderResetPassword);
router.post(
  '/reset-password/:token',
  requireGuestOnly,
  authLimiter,
  verifyCsrfToken,
  validateBody(resetPasswordSchema, (req) => `/reset-password/${req.params.token}`),
  authController.resetPassword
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

router.get('/verification', requireAuth, authController.renderHostVerification);
router.post(
  '/verification',
  requireAuth,
  uploadVerificationDocument,
  verifyCsrfToken,
  authController.submitHostVerification
);

router.post('/preferences/theme', verifyCsrfToken, authController.updateThemePreference);
router.post('/preferences/currency', verifyCsrfToken, authController.updateCurrencyPreference);

module.exports = router;
