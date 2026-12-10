const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { verifyCsrfToken } = require('../middleware/csrf');
const { promoCodeSchema, validateBody } = require('../middleware/validate');

const router = express.Router();

router.use(requireAuth, requireAdmin);

router.get('/', adminController.dashboard);
router.post('/users/:userId/suspend', verifyCsrfToken, adminController.toggleUserSuspension);
router.post('/listings/:listingId/toggle', verifyCsrfToken, adminController.toggleListingActive);
router.get('/verifications/:userId/document', adminController.viewVerificationDocument);
router.post('/verifications/:userId', verifyCsrfToken, adminController.reviewVerification);
router.post(
  '/promos',
  verifyCsrfToken,
  validateBody(promoCodeSchema, '/admin#promos'),
  adminController.createPromo
);
router.post('/promos/:promoId/toggle', verifyCsrfToken, adminController.togglePromo);
router.delete('/promos/:promoId', verifyCsrfToken, adminController.deletePromo);
router.post('/reports/:reportId', verifyCsrfToken, adminController.resolveReport);
router.post('/support/:ticketId', verifyCsrfToken, adminController.respondTicket);

module.exports = router;

