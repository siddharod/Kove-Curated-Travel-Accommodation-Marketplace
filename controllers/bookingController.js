const mongoose = require('mongoose');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const BlockedDate = require('../models/BlockedDate');
const PromoCode = require('../models/PromoCode');
const User = require('../models/User');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { parseUTCDate, todayUTC, diffNights, formatISODate } = require('../utils/dateUtils');
const { calculateBookingPricing } = require('../utils/pricingService');
const { calculateRefundEligibility } = require('../utils/cancellationService');
const { createNotification } = require('../utils/notificationService');
const { queueTransactionalEmail } = require('../utils/emailService');
const { getExchangeRates, convertFromUSD } = require('../utils/currencyService');
const { wantsJson } = require('../middleware/auth');

async function validateAndPriceBooking({ listingId, userId, checkInRaw, checkOutRaw, guestsRaw, promoCode = '' }) {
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
  const minNights = listing.minNights || 1;
  const maxNights = listing.maxNights || 60;
  if (nights < minNights) {
    throw new AppError(`Minimum stay for this property is ${minNights} night(s).`, 400);
  }
  if (nights > maxNights) {
    throw new AppError(`Maximum stay for this property is ${maxNights} night(s).`, 400);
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

  const pricing = await calculateBookingPricing({
    listing,
    checkIn,
    checkOut,
    promoCode,
    userId,
  });

  return {
    listing,
    checkIn,
    checkOut,
    guestsCount,
    ...pricing,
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

async function applyPromoRedemption(promoDoc, userId, session = null) {
  if (!promoDoc) return;
  const opts = session ? { session } : {};
  const existingIdx = (promoDoc.redemptions || []).findIndex(
    (r) => String(r.user) === String(userId)
  );

  // Atomic check against usageLimit and perUserLimit
  const updated = await PromoCode.findOneAndUpdate(
    {
      _id: promoDoc._id,
      isActive: true,
      usedCount: { $lt: promoDoc.usageLimit },
    },
    { $inc: { usedCount: 1 } },
    { new: true, ...opts }
  );

  if (!updated) {
    throw new AppError('Promo code usage limit reached during checkout.', 409);
  }

  if (existingIdx >= 0) {
    updated.redemptions[existingIdx].count += 1;
  } else {
    updated.redemptions.push({ user: userId, count: 1 });
  }
  await updated.save(opts);
}

async function persistBookingWithLocks(data, specialRequests = '') {
  const bookingId = new mongoose.Types.ObjectId();

  const createRecords = async (session = null) => {
    const opts = session ? { session } : undefined;

    const [overlapping, blockedOverlap] = await Promise.all([
      Booking.findOne(
        {
          listing: data.listing._id,
          status: 'confirmed',
          checkIn: { $lt: data.checkOut },
          checkOut: { $gt: data.checkIn },
        },
        null,
        opts
      ),
      BlockedDate.findOne(
        {
          listing: data.listing._id,
          dateKey: { $in: data.nightsKeys },
        },
        null,
        opts
      ),
    ]);

    if (overlapping) {
      throw new AppError('Selected dates overlap with an existing confirmed reservation.', 409);
    }
    if (blockedOverlap) {
      throw new AppError(
        `Date ${blockedOverlap.dateKey} is blocked by the host for maintenance or personal hold.`,
        409
      );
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

    if (data.promoDoc) {
      await applyPromoRedemption(data.promoDoc, data.guestId, session);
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
          priceBreakdown: {
            baseTotal: data.baseTotal,
            weekendCharges: data.weekendCharges,
            seasonalAdjustment: data.seasonalAdjustment,
            serviceFee: data.serviceFee,
            taxes: data.taxes,
            promoCode: data.promoCode || '',
            promoDiscount: data.promoDiscount || 0,
            currency: 'USD',
          },
          cancellationPolicySnapshot: data.listing.cancellationPolicy || 'moderate',
          status: 'confirmed',
          specialRequests,
        },
      ],
      opts
    );

    return created;
  };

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
  const { checkIn, checkOut, guests, promoCode } = req.query;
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

  const nights = diffNights(start, end);
  if (nights < (listing.minNights || 1)) {
    return res.status(400).json({
      available: false,
      message: `Minimum stay is ${listing.minNights || 1} night(s).`,
    });
  }
  if (nights > (listing.maxNights || 60)) {
    return res.status(400).json({
      available: false,
      message: `Maximum stay is ${listing.maxNights || 60} night(s).`,
    });
  }

  const guestsCount = Number(guests || 1);
  if (guestsCount > listing.maxGuests) {
    return res.status(400).json({
      available: false,
      message: `Maximum capacity is ${listing.maxGuests} guest(s).`,
    });
  }

  let pricing;
  try {
    pricing = await calculateBookingPricing({
      listing,
      checkIn: start,
      checkOut: end,
      promoCode: promoCode || '',
      userId: req.user ? req.user._id : null,
    });
  } catch (promoErr) {
    return res.status(400).json({
      available: false,
      message: promoErr.message,
    });
  }

  const [conflictLock, conflictBooking, blockedOverlap] = await Promise.all([
    BookedDate.findOne({ listing: listing._id, dateKey: { $in: pricing.nightsKeys } }).lean(),
    Booking.findOne({
      listing: listing._id,
      status: 'confirmed',
      checkIn: { $lt: end },
      checkOut: { $gt: start },
    }).lean(),
    BlockedDate.findOne({ listing: listing._id, dateKey: { $in: pricing.nightsKeys } }).lean(),
  ]);

  if (conflictLock || conflictBooking || blockedOverlap) {
    return res.json({
      available: false,
      message: blockedOverlap
        ? 'Some selected dates are blocked by the host for maintenance.'
        : 'Some of your selected dates are already booked.',
    });
  }

  const activeCurrency = res.locals.activeCurrency || 'USD';
  const fx = await getExchangeRates();
  const convertedTotal = Math.round(convertFromUSD(pricing.totalAmount, activeCurrency, fx.rates));

  return res.json({
    available: true,
    nights: pricing.nights,
    pricePerNight: pricing.pricePerNight,
    baseTotal: pricing.baseTotal,
    weekendCharges: pricing.weekendCharges,
    seasonalAdjustment: pricing.seasonalAdjustment,
    subtotal: pricing.accommodationSubtotal,
    serviceFee: pricing.serviceFee,
    taxes: pricing.taxes,
    taxRatePercent: pricing.taxRatePercent,
    promoCode: pricing.promoCode,
    promoDiscount: pricing.promoDiscount,
    promoMessage: pricing.promoMessage,
    totalAmount: pricing.totalAmount,
    displayCurrency: activeCurrency,
    convertedTotal,
    cancellationPolicy: listing.cancellationPolicy || 'moderate',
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
      promoCode: req.body.promoCode || '',
    });

    const booking = await persistBookingWithLocks(
      { ...validated, guestId: req.user._id },
      req.body.specialRequests || ''
    );

    const hostUser = await User.findById(validated.listing.host).select('fullName email');

    // Persistent in-app notifications (non-blocking)
    await Promise.allSettled([
      createNotification({
        recipientId: req.user._id,
        type: 'booking_confirmed',
        title: `Booking Confirmed · ${booking.confirmationCode}`,
        message: `Your stay at ${validated.listing.title} (${formatISODate(booking.checkIn)} → ${formatISODate(booking.checkOut)}) is confirmed.`,
        link: `/bookings/${booking._id}`,
      }),
      createNotification({
        recipientId: validated.listing.host,
        type: 'new_reservation',
        title: `New Reservation · ${booking.confirmationCode}`,
        message: `${req.user.fullName} booked ${validated.listing.title} for ${booking.nights} night(s).`,
        link: `/bookings/${booking._id}`,
      }),
    ]);

    // Asynchronous transactional emails (never blocks booking HTTP response)
    queueTransactionalEmail({
      to: req.user.email,
      template: 'bookingConfirmation',
      payload: {
        guestName: req.user.fullName,
        listingTitle: validated.listing.title,
        city: validated.listing.city,
        confirmationCode: booking.confirmationCode,
        checkIn: formatISODate(booking.checkIn),
        checkOut: formatISODate(booking.checkOut),
        nights: booking.nights,
        totalAmount: booking.totalAmount,
        bookingId: String(booking._id),
      },
      idempotencyKey: `booking-confirm-guest-${booking._id}`,
    });

    if (hostUser && hostUser.email) {
      queueTransactionalEmail({
        to: hostUser.email,
        template: 'newHostReservation',
        payload: {
          hostName: hostUser.fullName,
          guestName: req.user.fullName,
          listingTitle: validated.listing.title,
          confirmationCode: booking.confirmationCode,
          checkIn: formatISODate(booking.checkIn),
          checkOut: formatISODate(booking.checkOut),
          totalAmount: booking.totalAmount,
          bookingId: String(booking._id),
        },
        idempotencyKey: `booking-confirm-host-${booking._id}`,
      });
    }

    if (wantsJson(req)) {
      return res.status(201).json({
        status: 'success',
        bookingId: booking._id,
        confirmationCode: booking.confirmationCode,
        totalAmount: booking.totalAmount,
        priceBreakdown: booking.priceBreakdown,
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
  const isAdmin = req.user.isAdmin();

  if (!isGuest && !isHost && !isAdmin) {
    return next(new AppError('You do not have permission to view this booking.', 403));
  }

  const refundPreview =
    booking.status === 'confirmed'
      ? calculateRefundEligibility({ booking, cancelledBy: isHost ? 'host' : 'guest' })
      : booking.refundCalculation;

  return res.render('bookings/show', {
    pageTitle: `Reservation ${booking.confirmationCode}`,
    booking,
    isGuest,
    isHost,
    refundPreview,
  });
});

exports.cancelBooking = catchAsync(async (req, res, next) => {
  const booking = await Booking.findById(req.params.id)
    .populate('listing', 'title')
    .populate('guest', 'fullName email')
    .populate('host', 'fullName email');

  if (!booking) {
    return next(new AppError('Booking not found.', 404));
  }

  const userId = String(req.user._id);
  const isGuest = String(booking.guest._id) === userId;
  const isHost = String(booking.host._id) === userId;
  const isAdmin = req.user.isAdmin();

  if (!isGuest && !isHost && !isAdmin) {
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

  const actorRole = isAdmin ? 'admin' : isHost ? 'host' : 'guest';
  const refundCalc = calculateRefundEligibility({ booking, cancelledBy: actorRole });

  booking.status = 'cancelled';
  booking.cancelledAt = new Date();
  booking.cancelledBy = actorRole;
  booking.cancellationReason = String(req.body.cancellationReason || '').trim().slice(0, 500);
  booking.refundCalculation = refundCalc;
  await booking.save();

  await BookedDate.deleteMany({ booking: booking._id });

  const counterpartyId = isHost ? booking.guest._id : booking.host._id;
  await createNotification({
    recipientId: counterpartyId,
    type: 'booking_cancelled',
    title: `Booking Cancelled · ${booking.confirmationCode}`,
    message: `Reservation for ${booking.listing.title} was cancelled by the ${actorRole}. Refund eligibility: ${refundCalc.refundPercent}% ($${refundCalc.eligibleAmount}).`,
    link: `/bookings/${booking._id}`,
  });

  const executionNote =
    refundCalc.executionStatus === 'calculated_pending_gateway'
      ? 'Calculated eligibility — no automatic payment gateway configured'
      : 'Non-refundable under policy';

  if (booking.guest && booking.guest.email) {
    queueTransactionalEmail({
      to: booking.guest.email,
      template: 'bookingCancellation',
      payload: {
        recipientName: booking.guest.fullName,
        confirmationCode: booking.confirmationCode,
        listingTitle: booking.listing.title,
        checkIn: formatISODate(booking.checkIn),
        checkOut: formatISODate(booking.checkOut),
        cancelledBy: actorRole,
        refundPercent: refundCalc.refundPercent,
        eligibleAmount: refundCalc.eligibleAmount,
        executionNote,
        bookingId: String(booking._id),
      },
      idempotencyKey: `booking-cancel-guest-${booking._id}`,
    });
  }

  if (wantsJson(req)) {
    return res.json({
      status: 'success',
      bookingStatus: booking.status,
      refundCalculation: booking.refundCalculation,
    });
  }

  req.flash(
    'success',
    `Reservation ${booking.confirmationCode} cancelled. Eligible refund under ${booking.cancellationPolicySnapshot} policy: ${refundCalc.refundPercent}% ($${refundCalc.eligibleAmount}).`
  );
  return res.redirect(isHost ? '/dashboard/host' : '/dashboard/guest');
});
