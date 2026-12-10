const express = require('express');
const pageController = require('../controllers/pageController');

const router = express.Router();

router.get('/', pageController.home);
router.get('/about', pageController.about);
router.get('/help', pageController.help);
router.get('/privacy', pageController.privacy);
router.get('/terms', pageController.terms);
router.get('/robots.txt', pageController.robots);
router.get('/sitemap.xml', pageController.sitemap);
router.get('/api/tiles/:theme/:z/:x/:y', pageController.proxyMapTile);

module.exports = router;
