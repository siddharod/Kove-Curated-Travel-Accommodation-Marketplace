const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const RecentlyViewed = require('../models/RecentlyViewed');
const catchAsync = require('../utils/catchAsync');
const { todayUTC, MS_PER_DAY } = require('../utils/dateUtils');
const {
  getRecentlyViewedListings,
  getPersonalizedRecommendations,
} = require('../utils/recommendationService');

exports.guestDashboard = catchAsync(async (req, res) => {
  const today = todayUTC();

  const [allBookings, wishlistItems, userReviews, recentlyViewed, recommendedListings] =
    await Promise.all([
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
      getRecentlyViewedListings({ userId: req.user._id, session: req.session, limit: 4 }),
      getPersonalizedRecommendations({ userId: req.user._id, session: req.session, limit: 4 }),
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
    recentlyViewed,
    recommendedListings,
  });
});

exports.clearRecentlyViewed = catchAsync(async (req, res) => {
  if (req.user) {
    await RecentlyViewed.deleteMany({ user: req.user._id });
  }
  if (req.session) {
    req.session.recentlyViewedIds = [];
  }
  req.flash('success', 'Recently viewed browsing history cleared.');
  return res.redirect(req.get('Referer') || '/dashboard/guest');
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

async function computeHostAnalytics({ hostId, range = '6m', listingId = '' }) {
  const today = todayUTC();
  const hostListings = await Listing.find({ host: hostId }).sort({ createdAt: -1 }).lean();

  let targetListingIds = hostListings.map((l) => l._id);
  if (listingId && mongoose.Types.ObjectId.isValid(listingId)) {
    const owned = hostListings.find((l) => String(l._id) === String(listingId));
    if (owned) {
      targetListingIds = [owned._id];
    }
  }

  let rangeStart = null;
  let rangeDays = 180;
  let monthsCount = 6;
  if (range === '12m') {
    monthsCount = 12;
    rangeDays = 365;
  } else if (range === 'all') {
    monthsCount = 12;
    rangeDays = 365;
  }

  if (range !== 'all') {
    rangeStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - (monthsCount - 1), 1));
  }

  const bookingFilter = {
    host: hostId,
    listing: { $in: targetListingIds },
    status: { $in: ['confirmed', 'completed'] }, // Cancelled bookings strictly excluded
    ...(rangeStart ? { checkIn: { $gte: rangeStart } } : {}),
  };

  const [validBookings, allBookingsCount, recentReservations] = await Promise.all([
    Booking.find(bookingFilter).populate('listing', 'title city').lean(),
    Booking.countDocuments({ host: hostId, listing: { $in: targetListingIds } }),
    Booking.find({ host: hostId, listing: { $in: targetListingIds } })
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('listing', 'title city')
      .populate('guest', 'fullName email')
      .lean(),
  ]);

  const now = new Date();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  let totalRevenue = 0;
  let monthlyRevenue = 0;
  let totalBookedNights = 0;
  let upcomingBookings = 0;

  const monthlyMap = new Map();
  for (let i = monthsCount - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });
    monthlyMap.set(key, { key, label, revenue: 0, bookings: 0 });
  }

  const propertyPerfMap = new Map();

  for (const b of validBookings) {
    const amount = Number(b.totalAmount || 0);
    totalRevenue += amount;
    totalBookedNights += Number(b.nights || 0);

    if (b.status === 'confirmed' && new Date(b.checkOut) > today) {
      upcomingBookings += 1;
    }

    const d = new Date(b.checkIn);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    if (key === currentMonthKey) {
      monthlyRevenue += amount;
    }
    if (monthlyMap.has(key)) {
      const bucket = monthlyMap.get(key);
      bucket.revenue += amount;
      bucket.bookings += 1;
    }

    if (b.listing) {
      const lid = String(b.listing._id);
      if (!propertyPerfMap.has(lid)) {
        propertyPerfMap.set(lid, {
          listingId: lid,
          title: b.listing.title,
          city: b.listing.city,
          revenue: 0,
          bookings: 0,
          nights: 0,
        });
      }
      const pStat = propertyPerfMap.get(lid);
      pStat.revenue += amount;
      pStat.bookings += 1;
      pStat.nights += Number(b.nights || 0);
    }
  }

  const totalCapacityNights = Math.max(1, targetListingIds.length * rangeDays);
  const averageOccupancyRate = Math.min(
    100,
    Math.round((totalBookedNights / totalCapacityNights) * 1000) / 10
  );

  const ratedListings = hostListings.filter(
    (l) => targetListingIds.some((tid) => String(tid) === String(l._id)) && l.reviewCount > 0
  );
  const averageRating =
    ratedListings.length > 0
      ? Number(
          (
            ratedListings.reduce((sum, l) => sum + Number(l.averageRating || 0), 0) /
            ratedListings.length
          ).toFixed(2)
        )
      : 0;

  const popularProperties = [...propertyPerfMap.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 5);

  const monthlySeries = [...monthlyMap.values()];

  return {
    hostListings,
    selectedListingId: listingId,
    range,
    metrics: {
      totalListings: hostListings.length,
      monthlyRevenue,
      totalRevenue,
      totalBookings: validBookings.length,
      allBookingsIncludingCancelled: allBookingsCount,
      upcomingBookings,
      averageOccupancyRate,
      averageRating,
    },
    popularProperties,
    monthlySeries,
    recentReservations,
  };
}

exports.hostAnalytics = catchAsync(async (req, res) => {
  const range = ['6m', '12m', 'all'].includes(req.query.range) ? req.query.range : '6m';
  const listingId = req.query.listingId || '';

  const analytics = await computeHostAnalytics({
    hostId: req.user._id,
    range,
    listingId,
  });

  res.render('dashboards/analytics', {
    pageTitle: 'Host Analytics · Kove',
    ...analytics,
  });
});

exports.hostAnalyticsData = catchAsync(async (req, res) => {
  const range = ['6m', '12m', 'all'].includes(req.query.range) ? req.query.range : '6m';
  const listingId = req.query.listingId || '';

  const analytics = await computeHostAnalytics({
    hostId: req.user._id,
    range,
    listingId,
  });

  res.json({
    metrics: analytics.metrics,
    popularProperties: analytics.popularProperties,
    monthlySeries: analytics.monthlySeries,
  });
});

exports.computeHostAnalytics = computeHostAnalytics;
