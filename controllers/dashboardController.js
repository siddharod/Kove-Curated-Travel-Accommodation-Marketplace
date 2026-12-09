const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const catchAsync = require('../utils/catchAsync');
const { todayUTC } = require('../utils/dateUtils');

exports.guestDashboard = catchAsync(async (req, res) => {
  const today = todayUTC();

  const [allBookings, wishlistItems, userReviews] = await Promise.all([
    Booking.find({ guest: req.user._id })
      .sort({ checkIn: -1 })
      .populate('listing', 'title city country images pricePerNight')
      .populate('host', 'fullName isVerifiedHost')
      .lean(),
    Wishlist.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .populate({
        path: 'listing',
        match: { isActive: true },
        populate: { path: 'host', select: 'fullName' },
      })
      .lean(),
    Review.find({ author: req.user._id })
      .sort({ createdAt: -1 })
      .populate('listing', 'title city country images')
      .lean(),
  ]);

  const upcomingBookings = allBookings.filter(
    (b) => b.status === 'confirmed' && new Date(b.checkOut) > today
  );
  const pastBookings = allBookings.filter(
    (b) => b.status === 'completed' || (b.status === 'confirmed' && new Date(b.checkOut) <= today)
  );
  const cancelledBookings = allBookings.filter((b) => b.status === 'cancelled');
  const savedListings = wishlistItems.filter((w) => w.listing).map((w) => w.listing);

  res.render('dashboards/guest', {
    pageTitle: 'Guest Dashboard',
    upcomingBookings,
    pastBookings,
    cancelledBookings,
    savedListings,
    userReviews,
  });
});

exports.hostDashboard = catchAsync(async (req, res) => {
  const today = todayUTC();

  const hostListings = await Listing.find({ host: req.user._id })
    .sort({ createdAt: -1 })
    .lean();

  const listingIds = hostListings.map((l) => l._id);

  const [reservations, guestReviews] = await Promise.all([
    Booking.find({ host: req.user._id })
      .sort({ createdAt: -1 })
      .populate('listing', 'title city country images')
      .populate('guest', 'fullName email avatar')
      .lean(),
    Review.find({ listing: { $in: listingIds } })
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('listing', 'title city')
      .populate('author', 'fullName avatar')
      .lean(),
  ]);

  const upcomingReservations = reservations.filter(
    (r) => r.status === 'confirmed' && new Date(r.checkOut) > today
  );
  const totalRevenue = reservations
    .filter((r) => r.status === 'confirmed' || r.status === 'completed')
    .reduce((sum, r) => sum + (Number(r.totalAmount) || 0), 0);

  const activeRatings = hostListings.filter((l) => l.reviewCount > 0);
  const avgHostRating =
    activeRatings.length > 0
      ? (
          activeRatings.reduce((sum, l) => sum + l.averageRating, 0) / activeRatings.length
        ).toFixed(2)
      : 'New';

  res.render('dashboards/host', {
    pageTitle: 'Host Dashboard',
    hostListings,
    reservations,
    upcomingReservations,
    guestReviews,
    stats: {
      totalProperties: hostListings.length,
      totalBookings: reservations.length,
      upcomingCount: upcomingReservations.length,
      totalRevenue,
      avgHostRating,
    },
  });
});

