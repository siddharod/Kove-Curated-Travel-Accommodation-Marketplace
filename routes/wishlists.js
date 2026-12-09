const express = require('express');
const wishlistController = require('../controllers/wishlistController');
const { requireAuth } = require('../middleware/auth');
const { verifyCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/', requireAuth, wishlistController.index);
router.post('/toggle/:listingId', requireAuth, verifyCsrfToken, wishlistController.toggle);

module.exports = router;

