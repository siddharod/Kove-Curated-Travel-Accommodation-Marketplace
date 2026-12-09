const express = require('express');
const bookingController = require('../controllers/bookingController');
const { requireAuth } = require('../middleware/auth');
const { verifyCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/:id', requireAuth, bookingController.showBooking);
router.post('/:id/cancel', requireAuth, verifyCsrfToken, bookingController.cancelBooking);

module.exports = router;

