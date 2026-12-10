const express = require('express');
const dashboardController = require('../controllers/dashboardController');
const availabilityController = require('../controllers/availabilityController');
const { requireAuth, requireHost } = require('../middleware/auth');
const { verifyCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/guest', requireAuth, dashboardController.guestDashboard);
router.post('/recently-viewed/clear', verifyCsrfToken, dashboardController.clearRecentlyViewed);
router.get('/host', requireAuth, requireHost, dashboardController.hostDashboard);
router.get('/host/calendar', requireAuth, requireHost, availabilityController.renderHostCalendarOverview);
router.get('/host/analytics', requireAuth, requireHost, dashboardController.hostAnalytics);
router.get('/host/analytics/data', requireAuth, requireHost, dashboardController.hostAnalyticsData);

module.exports = router;
