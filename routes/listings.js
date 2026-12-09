const express = require('express');
const Listing = require('../models/Listing');
const listingController = require('../controllers/listingController');
const bookingController = require('../controllers/bookingController');
const reviewController = require('../controllers/reviewController');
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
  validateBody,
} = require('../middleware/validate');
const Review = require('../models/Review');

const router = express.Router();

// Discovery & Search
router.get('/', listingController.index);

// Host Create Listing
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

// Availability check API
router.get('/:id/availability', bookingController.checkAvailability);

// Listing Detail
router.get('/:id', listingController.showListing);

// Host Edit / Update / Delete Listing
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

// Bookings on Listing
router.post(
  '/:id/bookings',
  requireAuth,
  writeLimiter,
  verifyCsrfToken,
  validateBody(bookingSchema, (req) => `/listings/${req.params.id}`),
  bookingController.createBooking
);

// Reviews on Listing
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

module.exports = router;

