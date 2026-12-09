const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const { requireAuth, requireHost } = require('../middleware/auth');

const router = express.Router();

router.get('/guest', requireAuth, dashboardController.guestDashboard);
router.get('/host', requireAuth, requireHost, dashboardController.hostDashboard);

module.exports = router;

