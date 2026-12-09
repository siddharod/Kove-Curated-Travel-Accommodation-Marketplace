const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { SERVICE_FEE_RATE } = require('../utils/constants');
const { parseUTCDate, todayUTC, diffNights, enumerateNights } = require('../utils/dateUtils');
const { wantsJson } = require('../middleware/auth');

async function validateAndPriceBooking({ listingId, userId, checkInRaw, checkOutRaw, guestsRaw }) {
  const listing = await Listing.findById(listingId);
  if (!listing || !listing.isActive) {
    throw new AppError('The selected property listing was not found.', 404);
  }

  if (String(listing.host) === String(userId)) {
    throw new AppError('Hosts cannot book their own property.', 400);
  }

  const checkIn = parseUTCDate(checkInRaw);
  const checkOut = parseUTCDate(checkOutRaw);
  const today = todayUTC();

  if (!checkIn || !checkOut) {
    throw new AppError('Please provide valid check-in and check-out dates.', 400);
  }
  if (checkIn < today) {
    throw new AppError('Check-in date cannot be in the past.', 400);
  }
  if (checkOut <= checkIn) {
    throw new AppError('Check-out date must be at least one day after check-in.', 400);
  }

  const nights = diffNights(checkIn, checkOut);
  if (nights > 60) {
    throw new AppError('Single bookings cannot exceed 60 nights.', 400);
  }

  const guestsCount = Number(guestsRaw);
  if (!Number.isInteger(guestsCount) || guestsCount < 1) {
    throw new AppError('At least 1 guest is required.', 400);
  }
  if (guestsCount > listing.maxGuests) {
    throw new AppError(
      `This property accommodates a maximum of ${listing.maxGuests} guest(s).`,
      400
    );
  }

  const nightsKeys = enumerateNights(checkIn, checkOut);
  const subtotal = nights * listing.pricePerNight;
  const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE);
  const totalAmount = subtotal + serviceFee;

  return {
    listing,
    checkIn,
    checkOut,
    nights,
    nightsKeys,
    guestsCount,
    pricePerNight: listing.pricePerNight,
    subtotal,
    serviceFee,
    totalAmount,
  };
}

function isTransactionUnsupportedError(err) {
  const msg = String(err && err.message ? err.message : '');
  return (
    err.code === 20 ||
    err.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set')
  );
}

async function persistBookingWithLocks(data, specialRequests = '') {
  const bookingId = new mongoose.Types.ObjectId();

  const createRecords = async (session = null) => {
    const opts = session ? { session } : undefined;

    const overlapping = await Booking.findOne(
      {
        listing: data.listing._id,
        status: 'confirmed',
        checkIn: { $lt: data.checkOut },
        checkOut: { $gt: data.checkIn },
      },
      null,
      opts
    );

    if (overlapping) {
      throw new AppError('Selected dates overlap with an existing confirmed reservation.', 409);
    }

    const lockDocs = data.nightsKeys.map((dateKey) => ({
      listing: data.listing._id,
      dateKey,
      booking: bookingId,
    }));

    try {
      await BookedDate.insertMany(lockDocs, { ordered: true, ...(session ? { session } : {}) });
    } catch (lockErr) {
      if (lockErr.code === 11000) {
        throw new AppError('Those dates are no longer available. Please choose different dates.', 409);
      }
      throw lockErr;
    }

    const [created] = await Booking.create(
      [
        {
          _id: bookingId,
          guest: data.guestId,
          listing: data.listing._id,
          host: data.listing.host,
          checkIn: data.checkIn,
          checkOut: data.checkOut,
          guestsCount: data.guestsCount,
          nights: data.nights,
          pricePerNight: data.pricePerNight,
          serviceFee: data.serviceFee,
          totalAmount: data.totalAmount,
          status: 'confirmed',
          specialRequests,
        },
      ],
      opts
    );

    return created;
  };

  // Attempt full multi-document ACID transaction when running on a replica set / Atlas
  const session = await mongoose.startSession();
  try {
    let createdBooking = null;
    await session.withTransaction(async () => {
      createdBooking = await createRecords(session);
    });
    return createdBooking;
  } catch (err) {
    if (!isTransactionUnsupportedError(err)) {
      throw err;
    }
    // Standalone MongoDB fallback: BookedDate unique compound index guarantees atomic lock
    try {
      return await createRecords(null);
    } catch (fallbackErr) {
      await BookedDate.deleteMany({ booking: bookingId });
      await Booking.deleteOne({ _id: bookingId });
      throw fallbackErr;
    }
  } finally {
    await session.endSession();
  }
}

exports.checkAvailability = catchAsync(async (req, res) => {
  const { checkIn, checkOut, guests } = req.query;
  const listing = await Listing.findById(req.params.id);
  if (!listing || !listing.isActive) {
    return res.status(404).json({ available: false, message: 'Listing not found.' });
  }

  const start = parseUTCDate(checkIn);
  const end = parseUTCDate(checkOut);
  const today = todayUTC();

  if (!start || !end) {
    return res.status(400).json({ available: false, message: 'Select valid check-in and check-out dates.' });
  }
  if (start < today) {
    return res.status(400).json({ available: false, message: 'Check-in cannot be in the past.' });
  }
  if (end <= start) {
    return res.status(400).json({ available: false, message: 'Check-out must be after check-in.' });
  }

  const guestsCount = Number(guests || 1);
  if (guestsCount > listing.maxGuests) {
    return res.status(400).json({
      available: false,
      message: `Maximum capacity is ${listing.maxGuests} guest(s).`,
    });
  }

  const nightsKeys = enumerateNights(start, end);
  const [conflictLock, conflictBooking] = await Promise.all([
    BookedDate.findOne({ listing: listing._id, dateKey: { $in: nightsKeys } }).lean(),
    Booking.findOne({
      listing: listing._id,
      status: 'confirmed',
      checkIn: { $lt: end },
      checkOut: { $gt: start },
    }).lean(),
  ]);

  if (conflictLock || conflictBooking) {
    return res.json({
      available: false,
      message: 'Some of your selected dates are already booked.',
    });
  }

  const nights = nightsKeys.length;
  const subtotal = nights * listing.pricePerNight;
  const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE);
  const totalAmount = subtotal + serviceFee;

  return res.json({
    available: true,
    nights,
    pricePerNight: listing.pricePerNight,
    subtotal,
    serviceFee,
    totalAmount,
  });
});

exports.createBooking = catchAsync(async (req, res) => {
  try {
    const validated = await validateAndPriceBooking({
      listingId: req.params.id,
      userId: req.user._id,
      checkInRaw: req.body.checkIn,
      checkOutRaw: req.body.checkOut,
      guestsRaw: req.body.guestsCount,
    });

    const booking = await persistBookingWithLocks(
      { ...validated, guestId: req.user._id },
      req.body.specialRequests || ''
    );

    if (wantsJson(req)) {
      return res.status(201).json({
        status: 'success',
        bookingId: booking._id,
        confirmationCode: booking.confirmationCode,
        totalAmount: booking.totalAmount,
      });
    }

    req.flash(
      'success',
      `Reservation confirmed! Your confirmation code is ${booking.confirmationCode}.`
    );
    return res.redirect(`/bookings/${booking._id}`);
  } catch (err) {
    if (err.isOperational) {
      if (wantsJson(req)) {
        return res.status(err.statusCode || 400).json({ status: 'fail', message: err.message });
      }
      req.flash('error', err.message);
      return res.redirect(`/listings/${req.params.id}`);
    }
    throw err;
  }
});

exports.showBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id)
    .populate({
      path: 'listing',
      select: '+exactAddress',
    })
    .populate('guest', 'fullName email phone avatar')
    .populate('host', 'fullName email phone avatar isVerifiedHost');

  if (!booking) {
    return next(new AppError('Booking record not found.', 404));
  }

  const userId = String(req.user._id);
  const isGuest = String(booking.guest._id) === userId;
  const isHost = String(booking.host._id) === userId;

  if (!isGuest && !isHost) {
    return next(new AppError('You do not have permission to view this booking.', 403));
  }

  return res.render('bookings/show', {
    pageTitle: `Reservation ${booking.confirmationCode}`,
    booking,
    isGuest,
    isHost,
  });
});

exports.cancelBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id);
  if (!booking) {
    return next(new AppError('Booking not found.', 404));
  }

  const userId = String(req.user._id);
  const isGuest = String(booking.guest) === userId;
  const isHost = String(booking.host) === userId;

  if (!isGuest && !isHost) {
    return next(new AppError('You do not have permission to cancel this reservation.', 403));
  }

  if (booking.status === 'cancelled') {
    req.flash('error', 'This reservation has already been cancelled.');
    return res.redirect(`/bookings/${booking._id}`);
  }

  if (booking.status === 'completed' || booking.checkOut <= todayUTC()) {
    req.flash('error', 'Completed stays cannot be cancelled.');
    return res.redirect(`/bookings/${booking._id}`);
  }

  booking.status = 'cancelled';
  booking.cancelledAt = new Date();
  booking.cancelledBy = isHost ? 'host' : 'guest';
  await booking.save();

  // Release locked dates immediately so other travelers can book those nights
  await BookedDate.deleteMany({ booking: booking._id });

  req.flash('success', `Reservation ${booking.confirmationCode} has been cancelled.`);
  return res.redirect(isHost ? '/dashboard/host' : '/dashboard/guest');
});

