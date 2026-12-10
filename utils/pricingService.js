const PromoCode = require('../models/PromoCode');
const AppError = require('./AppError');
const { SERVICE_FEE_RATE } = require('./constants');
const { enumerateNights, parseUTCDate } = require('./dateUtils');

function resolveNightRate(listing, dateKey) {
  const special = (listing.specialDateRates || []).find((r) => r.dateKey === dateKey);
  if (special) {
    return {
      nightlyBase: Number(special.nightlyPrice),
      source: 'special',
      label: special.label || 'Special date rate',
    };
  }

  const seasonal = (listing.seasonalRates || []).find(
    (s) => dateKey >= s.startDate && dateKey <= s.endDate
  );
  if (seasonal) {
    return {
      nightlyBase: Number(seasonal.nightlyPrice),
      source: 'seasonal',
      label: seasonal.label || 'Seasonal rate',
    };
  }

  return {
    nightlyBase: Number(listing.pricePerNight),
    source: 'base',
    label: 'Standard rate',
  };
}

async function validatePromoCode({ code, userId, bookingSubtotal }) {
  const normalized = String(code || '').trim().toUpperCase();
  if (!normalized) {
    return { valid: false, promo: null, discountAmount: 0, message: '' };
  }

  const promo = await PromoCode.findOne({ code: normalized });
  if (!promo || !promo.isActive) {
    throw new AppError('Promo code is invalid or no longer active.', 400);
  }

  if (promo.expiresAt && new Date(promo.expiresAt).getTime() < Date.now()) {
    throw new AppError('This promo code has expired.', 400);
  }

  if (promo.usedCount >= promo.usageLimit) {
    throw new AppError('This promo code has reached its total redemption limit.', 400);
  }

  if (promo.minBookingAmount && bookingSubtotal < promo.minBookingAmount) {
    throw new AppError(
      `Promo code ${promo.code} requires a minimum accommodation subtotal of $${promo.minBookingAmount}.`,
      400
    );
  }

  if (userId) {
    const userRedemption = (promo.redemptions || []).find(
      (r) => String(r.user) === String(userId)
    );
    if (userRedemption && userRedemption.count >= promo.perUserLimit) {
      throw new AppError('You have already redeemed this promo code the maximum number of times.', 400);
    }
  }

  let discountAmount = 0;
  if (promo.discountType === 'percentage') {
    discountAmount = Math.round((bookingSubtotal * promo.discountValue) / 100);
    if (promo.maxDiscount !== null && promo.maxDiscount !== undefined) {
      discountAmount = Math.min(discountAmount, promo.maxDiscount);
    }
  } else {
    discountAmount = Math.round(promo.discountValue);
  }

  discountAmount = Math.min(discountAmount, bookingSubtotal);

  return {
    valid: true,
    promo,
    code: promo.code,
    discountAmount,
    message: `${promo.code} applied (-$${discountAmount})`,
  };
}

async function calculateBookingPricing({ listing, checkIn, checkOut, promoCode = '', userId = null }) {
  const nightsKeys = enumerateNights(checkIn, checkOut);
  const nights = nightsKeys.length;
  const basePricePerNight = Number(listing.pricePerNight);
  const weekendPercent = Number(listing.weekendSurchargePercent || 0);
  const taxRatePercent = listing.taxRatePercent !== undefined ? Number(listing.taxRatePercent) : 8;

  let baseTotal = 0;
  let seasonalAdjustment = 0;
  let weekendCharges = 0;

  for (const dateKey of nightsKeys) {
    const resolved = resolveNightRate(listing, dateKey);
    baseTotal += basePricePerNight;
    seasonalAdjustment += resolved.nightlyBase - basePricePerNight;

    if (weekendPercent > 0) {
      const utcDate = parseUTCDate(dateKey);
      const dayOfWeek = utcDate.getUTCDay(); // 5 = Fri, 6 = Sat
      if (dayOfWeek === 5 || dayOfWeek === 6) {
        weekendCharges += Math.round((resolved.nightlyBase * weekendPercent) / 100);
      }
    }
  }

  const accommodationSubtotal = Math.max(0, baseTotal + seasonalAdjustment + weekendCharges);
  const serviceFee = Math.round(accommodationSubtotal * SERVICE_FEE_RATE);
  const taxes = Math.round((accommodationSubtotal * taxRatePercent) / 100);

  let appliedPromoCode = '';
  let promoDiscount = 0;
  let promoDoc = null;
  let promoMessage = '';

  if (promoCode && String(promoCode).trim()) {
    const promoResult = await validatePromoCode({
      code: promoCode,
      userId,
      bookingSubtotal: accommodationSubtotal,
    });
    appliedPromoCode = promoResult.code;
    promoDiscount = promoResult.discountAmount;
    promoDoc = promoResult.promo;
    promoMessage = promoResult.message;
  }

  const totalAmount = Math.max(0, accommodationSubtotal + serviceFee + taxes - promoDiscount);

  return {
    nights,
    nightsKeys,
    pricePerNight: basePricePerNight,
    baseTotal,
    seasonalAdjustment,
    weekendCharges,
    accommodationSubtotal,
    serviceFee,
    taxes,
    taxRatePercent,
    promoCode: appliedPromoCode,
    promoDiscount,
    promoDoc,
    promoMessage,
    totalAmount,
  };
}

module.exports = {
  resolveNightRate,
  validatePromoCode,
  calculateBookingPricing,
};

