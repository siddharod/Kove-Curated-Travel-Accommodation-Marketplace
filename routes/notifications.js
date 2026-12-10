const express = require('express');
const notificationController = require('../controllers/notificationController');
const { requireAuth } = require('../middleware/auth');
const { verifyCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/', requireAuth, notificationController.index);
router.post('/read-all', requireAuth, verifyCsrfToken, notificationController.markAllRead);
router.post('/:id/read', requireAuth, verifyCsrfToken, notificationController.markRead);
router.delete('/:id', requireAuth, verifyCsrfToken, notificationController.remove);

module.exports = router;

