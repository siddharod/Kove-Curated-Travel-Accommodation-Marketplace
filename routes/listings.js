const express = require('express');
const Listing = require('../models/Listing');
const Review = require('../models/Review');
const listingController = require('../controllers/listingController');
const bookingController = require('../controllers/bookingController');
const reviewController = require('../controllers/reviewController');
const availabilityController = require('../controllers/availabilityController');
const {
  requireAuth,
  requireHost,
  verifyListingOwnership,
  verifyReviewOwnership,
} = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimiter');
const { uploadListingImages } = require('../middleware/upload');
const { verifyCsrfToken } = require('../middleware/csrf');
const {
  listingSchema,
  bookingSchema,
  reviewSchema,
  maintenanceBlockSchema,
  reportSchema,
  validateBody,
} = require('../middleware/validate');

const router = express.Router();

router.get('/', listingController.index);

router.get('/new', requireAuth, requireHost, listingController.renderNew);
router.post(
  '/',
  requireAuth,
  requireHost,
  writeLimiter,
  uploadListingImages,
  verifyCsrfToken,
  validateBody(listingSchema, '/listings/new'),
  listingController.createListing
);

router.get('/:id/availability', bookingController.checkAvailability);
router.get('/:id/calendar/data', availabilityController.getCalendarData);

router.post(
  '/:id/calendar/block',
  requireAuth,
  requireHost,
  verifyCsrfToken,
  verifyListingOwnership(Listing),
  validateBody(maintenanceBlockSchema, (req) => `/dashboard/host/calendar?listingId=${req.params.id}`),
  availabilityController.blockDateRange
);

router.post(
  '/:id/calendar/unblock',
  requireAuth,
  requireHost,
  verifyCsrfToken,
  verifyListingOwnership(Listing),
  availabilityController.unblockDateRange
);

router.post(
  '/:id/pricing-rules',
  requireAuth,
  requireHost,
  verifyCsrfToken,
  verifyListingOwnership(Listing),
  availabilityController.updateDynamicPricingRules
);

router.get('/:id', listingController.showListing);

router.get(
  '/:id/edit',
  requireAuth,
  requireHost,
  verifyListingOwnership(Listing),
  listingController.renderEdit
);
router.put(
  '/:id',
  requireAuth,
  requireHost,
  writeLimiter,
  verifyListingOwnership(Listing),
  uploadListingImages,
  verifyCsrfToken,
  validateBody(listingSchema, (req) => `/listings/${req.params.id}/edit`),
  listingController.updateListing
);
router.delete(
  '/:id',
  requireAuth,
  requireHost,
  verifyCsrfToken,
  verifyListingOwnership(Listing),
  listingController.deleteListing
);

router.post(
  '/:id/bookings',
  requireAuth,
  writeLimiter,
  verifyCsrfToken,
  validateBody(bookingSchema, (req) => `/listings/${req.params.id}`),
  bookingController.createBooking
);

router.post(
  '/:id/reviews',
  requireAuth,
  writeLimiter,
  verifyCsrfToken,
  validateBody(reviewSchema, (req) => `/listings/${req.params.id}#reviews`),
  reviewController.createReview
);
router.put(
  '/:id/reviews/:reviewId',
  requireAuth,
  verifyCsrfToken,
  verifyReviewOwnership(Review),
  validateBody(reviewSchema, (req) => `/listings/${req.params.id}#reviews`),
  reviewController.updateReview
);
router.delete(
  '/:id/reviews/:reviewId',
  requireAuth,
  verifyCsrfToken,
  verifyReviewOwnership(Review),
  reviewController.deleteReview
);

router.post(
  '/:id/report',
  requireAuth,
  writeLimiter,
  verifyCsrfToken,
  validateBody(reportSchema, (req) => `/listings/${req.params.id}`),
  listingController.reportListing
);

module.exports = router;
