const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const BlockedDate = require('../models/BlockedDate');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { enumerateNights, parseUTCDate, todayUTC, formatISODate } = require('../utils/dateUtils');
const { wantsJson } = require('../middleware/auth');

exports.renderHostCalendarOverview = catchAsync(async (req, res) => {
  const hostListings = await Listing.find({ host: req.user._id }).sort({ createdAt: -1 }).lean();
  if (hostListings.length === 0) {
    req.flash('error', 'Publish a property first to manage availability calendars.');
    return res.redirect('/listings/new');
  }

  const selectedId = req.query.listingId || String(hostListings[0]._id);
  const selectedListing = hostListings.find((l) => String(l._id) === String(selectedId)) || hostListings[0];

  const [bookings, blockedDates] = await Promise.all([
    Booking.find({ listing: selectedListing._id, status: 'confirmed' })
      .sort({ checkIn: 1 })
      .populate('guest', 'fullName email')
      .lean(),
    BlockedDate.find({ listing: selectedListing._id }).sort({ dateKey: 1 }).lean(),
  ]);

  return res.render('dashboards/calendar', {
    pageTitle: `Availability Calendar · ${selectedListing.title}`,
    hostListings,
    selectedListing,
    bookings,
    blockedDates,
  });
});

exports.getCalendarData = catchAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.id).lean();
  if (!listing) {
    return next(new AppError('Property not found.', 404));
  }

  const isOwner = req.user && String(listing.host) === String(req.user._id);
  const monthParam = String(req.query.month || '').trim();
  const now = new Date();
  const [year, month] = /^\d{4}-\d{2}$/.test(monthParam)
    ? monthParam.split('-').map(Number)
    : [now.getUTCFullYear(), now.getUTCMonth() + 1];

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}`;

  const [bookedDates, blockedDates, bookings] = await Promise.all([
    BookedDate.find({ listing: listing._id, dateKey: { $regex: `^${monthPrefix}` } })
      .select('dateKey booking -_id')
      .lean(),
    BlockedDate.find({ listing: listing._id, dateKey: { $regex: `^${monthPrefix}` } })
      .select('dateKey reason note -_id')
      .lean(),
    isOwner
      ? Booking.find({ listing: listing._id, status: 'confirmed' })
          .populate('guest', 'fullName email')
          .select('checkIn checkOut confirmationCode guest guestsCount totalAmount')
          .lean()
      : Promise.resolve([]),
  ]);

  return res.json({
    month: monthPrefix,
    listingId: String(listing._id),
    basePrice: listing.pricePerNight,
    weekendSurchargePercent: listing.weekendSurchargePercent || 0,
    seasonalRates: listing.seasonalRates || [],
    specialDateRates: listing.specialDateRates || [],
    bookedDateKeys: bookedDates.map((d) => d.dateKey),
    blockedDates: blockedDates.map((b) => ({
      dateKey: b.dateKey,
      reason: isOwner ? b.reason : 'unavailable',
      note: isOwner ? b.note : '',
    })),
    bookings: bookings.map((b) => ({
      id: String(b._id),
      confirmationCode: b.confirmationCode,
      guestName: b.guest ? b.guest.fullName : 'Guest',
      checkIn: formatISODate(b.checkIn),
      checkOut: formatISODate(b.checkOut),
      guestsCount: b.guestsCount,
      totalAmount: b.totalAmount,
    })),
  });
});

exports.blockDateRange = catchAsync(async (req, res) => {
  const listing = req.listing;
  const start = parseUTCDate(req.body.startDate);
  const end = parseUTCDate(req.body.endDate);
  const today = todayUTC();

  if (!start || !end) {
    const msg = 'Select valid start and end dates to block.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }
  if (start < today) {
    const msg = 'Cannot block dates in the past.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }
  if (end < start) {
    const msg = 'End date must be on or after start date.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }

  // Inclusive range for manual maintenance blocks: add 1 day to end for enumerateNights
  const endExclusive = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const dateKeys = enumerateNights(start, endExclusive);
  if (dateKeys.length > 90) {
    const msg = 'You can block up to 90 days in a single maintenance range.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }

  // Critical rule: Maintenance blocks cannot overlap existing confirmed reservations
  const bookedOverlap = await BookedDate.findOne({
    listing: listing._id,
    dateKey: { $in: dateKeys },
  }).lean();

  if (bookedOverlap) {
    const msg = `Cannot block ${bookedOverlap.dateKey}: a confirmed guest reservation already covers that date.`;
    if (wantsJson(req)) return res.status(409).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }

  const bulkOps = dateKeys.map((dateKey) => ({
    updateOne: {
      filter: { listing: listing._id, dateKey },
      update: {
        $set: {
          reason: req.body.reason || 'maintenance',
          note: req.body.note || '',
          createdBy: req.user._id,
        },
      },
      upsert: true,
    },
  }));

  await BlockedDate.bulkWrite(bulkOps);

  if (wantsJson(req)) {
    return res.status(200).json({ status: 'success', blockedCount: dateKeys.length, dateKeys });
  }
  req.flash('success', `Blocked ${dateKeys.length} date(s) for ${req.body.reason || 'maintenance'}.`);
  return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
});

exports.unblockDateRange = catchAsync(async (req, res) => {
  const listing = req.listing;
  const start = parseUTCDate(req.body.startDate || req.body.dateKey);
  const end = parseUTCDate(req.body.endDate || req.body.startDate || req.body.dateKey);

  if (!start || !end || end < start) {
    const msg = 'Select valid start and end dates to unblock.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
  }

  const endExclusive = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  const dateKeys = enumerateNights(start, endExclusive);

  const result = await BlockedDate.deleteMany({
    listing: listing._id,
    dateKey: { $in: dateKeys },
  });

  if (wantsJson(req)) {
    return res.json({ status: 'success', unblockedCount: result.deletedCount });
  }
  req.flash('success', `Unblocked ${result.deletedCount} manual maintenance date(s).`);
  return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
});

exports.updateDynamicPricingRules = catchAsync(async (req, res) => {
  const listing = req.listing;
  const {
    weekendSurchargePercent,
    minNights,
    maxNights,
    cancellationPolicy,
    seasonalLabel,
    seasonalStart,
    seasonalEnd,
    seasonalPrice,
    specialDateKey,
    specialPrice,
    specialLabel,
  } = req.body;

  if (weekendSurchargePercent !== undefined && weekendSurchargePercent !== '') {
    listing.weekendSurchargePercent = Math.min(100, Math.max(0, Number(weekendSurchargePercent)));
  }
  if (minNights) listing.minNights = Math.min(30, Math.max(1, Number(minNights)));
  if (maxNights) listing.maxNights = Math.min(180, Math.max(listing.minNights, Number(maxNights)));
  if (['flexible', 'moderate', 'strict'].includes(cancellationPolicy)) {
    listing.cancellationPolicy = cancellationPolicy;
  }

  if (seasonalLabel && seasonalStart && seasonalEnd && seasonalPrice) {
    if (seasonalEnd < seasonalStart) {
      req.flash('error', 'Seasonal end date must be on or after start date.');
      return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
    }
    listing.seasonalRates.push({
      label: seasonalLabel.trim(),
      startDate: seasonalStart,
      endDate: seasonalEnd,
      nightlyPrice: Number(seasonalPrice),
    });
  }

  if (specialDateKey && specialPrice) {
    listing.specialDateRates = listing.specialDateRates.filter((r) => r.dateKey !== specialDateKey);
    listing.specialDateRates.push({
      dateKey: specialDateKey,
      nightlyPrice: Number(specialPrice),
      label: (specialLabel || 'Special rate').trim(),
    });
  }

  await listing.save();
  req.flash('success', 'Dynamic pricing and stay rules updated.');
  return res.redirect(`/dashboard/host/calendar?listingId=${listing._id}`);
});

