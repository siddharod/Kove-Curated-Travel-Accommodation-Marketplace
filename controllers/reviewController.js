const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { wantsJson } = require('../middleware/auth');
const { createNotification } = require('../utils/notificationService');

exports.createReview = catchAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing || !listing.isActive) {
    return next(new AppError('Listing not found.', 404));
  }

  const now = new Date();
  const bookingQuery = {
    listing: listing._id,
    guest: req.user._id,
    status: { $in: ['confirmed', 'completed'] },
  };
  if (req.body.bookingId) {
    bookingQuery._id = req.body.bookingId;
  }

  const candidateBookings = await Booking.find(bookingQuery).sort({ checkOut: -1 });
  const completedBookings = candidateBookings.filter(
    (b) => b.status === 'completed' || b.checkOut <= now
  );

  if (completedBookings.length === 0) {
    const msg = 'Only guests who have completed a stay at this property can leave a review.';
    if (wantsJson(req)) {
      return res.status(403).json({ status: 'fail', message: msg });
    }
    req.flash('error', msg);
    return res.redirect(`/listings/${listing._id}#reviews`);
  }

  const existingReviews = await Review.find({
    booking: { $in: completedBookings.map((b) => b._id) },
  }).select('booking');
  const reviewedSet = new Set(existingReviews.map((r) => String(r.booking)));
  const eligibleBooking = completedBookings.find((b) => !reviewedSet.has(String(b._id)));

  if (!eligibleBooking) {
    const msg = 'You have already submitted a review for your completed stay.';
    if (wantsJson(req)) {
      return res.status(409).json({ status: 'fail', message: msg });
    }
    req.flash('error', msg);
    return res.redirect(`/listings/${listing._id}#reviews`);
  }

  await Review.create({
    listing: listing._id,
    author: req.user._id,
    booking: eligibleBooking._id,
    rating: Number(req.body.rating),
    comment: req.body.comment,
  });

  await Review.recalculateListingRating(listing._id);

  await createNotification({
    recipientId: listing.host,
    type: 'new_review',
    title: `New ${req.body.rating}-Star Review`,
    message: `${req.user.fullName} left a review on ${listing.title}.`,
    link: `/listings/${listing._id}#reviews`,
  });

  req.flash('success', 'Thank you! Your review has been published.');
  return res.redirect(`/listings/${listing._id}#reviews`);
});

exports.updateReview = catchAsync(async (req, res) => {
  const review = req.review;
  review.rating = Number(req.body.rating);
  review.comment = req.body.comment;
  await review.save();

  await Review.recalculateListingRating(review.listing);

  req.flash('success', 'Your review has been updated.');
  return res.redirect(`/listings/${review.listing}#reviews`);
});

exports.deleteReview = catchAsync(async (req, res) => {
  const review = req.review;
  const listingId = review.listing;
  await Review.findByIdAndDelete(review._id);

  await Review.recalculateListingRating(listingId);

  req.flash('success', 'Your review has been deleted.');
  return res.redirect(`/listings/${listingId}#reviews`);
});
