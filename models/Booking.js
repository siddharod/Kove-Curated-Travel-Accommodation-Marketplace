const mongoose = require('mongoose');
const crypto = require('crypto');

const { Schema } = mongoose;

const bookingSchema = new Schema(
  {
    guest: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    listing: { type: Schema.Types.ObjectId, ref: 'Listing', required: true, index: true },
    host: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    checkIn: { type: Date, required: [true, 'Check-in date is required'] },
    checkOut: { type: Date, required: [true, 'Check-out date is required'] },
    guestsCount: {
      type: Number,
      required: [true, 'Guest count is required'],
      min: [1, 'At least 1 guest is required'],
    },
    nights: {
      type: Number,
      required: true,
      min: [1, 'Booking must be at least 1 night'],
    },
    pricePerNight: {
      type: Number,
      required: true,
      min: [1, 'Price per night must be positive'],
    },
    serviceFee: { type: Number, required: true, min: 0, default: 0 },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total amount cannot be negative'],
    },
    priceBreakdown: {
      baseTotal: { type: Number, default: 0 },
      weekendCharges: { type: Number, default: 0 },
      seasonalAdjustment: { type: Number, default: 0 },
      serviceFee: { type: Number, default: 0 },
      taxes: { type: Number, default: 0 },
      promoCode: { type: String, default: '' },
      promoDiscount: { type: Number, default: 0 },
      currency: { type: String, default: 'USD' },
    },
    cancellationPolicySnapshot: {
      type: String,
      enum: ['flexible', 'moderate', 'strict'],
      default: 'moderate',
    },
    status: {
      type: String,
      enum: ['confirmed', 'cancelled', 'completed'],
      default: 'confirmed',
      index: true,
    },
    confirmationCode: {
      type: String,
      unique: true,
      required: true,
      default: () => `KV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    },
    specialRequests: {
      type: String,
      trim: true,
      maxlength: [500, 'Special requests cannot exceed 500 characters'],
      default: '',
    },
    cancelledAt: { type: Date, default: null },
    cancelledBy: { type: String, enum: ['guest', 'host', 'admin', null], default: null },
    cancellationReason: { type: String, trim: true, maxlength: 500, default: '' },
    refundCalculation: {
      eligibleAmount: { type: Number, default: 0 },
      refundPercent: { type: Number, default: 0 },
      policyApplied: { type: String, default: '' },
      calculatedAt: { type: Date, default: null },
      executionStatus: {
        type: String,
        enum: ['not_applicable', 'calculated_pending_gateway', 'no_refund_eligible'],
        default: 'not_applicable',
      },
    },
  },
  {
    timestamps: true,
  }
);

bookingSchema.index({ listing: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ guest: 1, checkIn: -1 });
bookingSchema.index({ host: 1, checkIn: -1 });

bookingSchema.virtual('isCompletedStay').get(function isCompletedStay() {
  if (this.status === 'completed') return true;
  if (this.status === 'confirmed' && this.checkOut) {
    return this.checkOut.getTime() <= Date.now();
  }
  return false;
});

module.exports = mongoose.model('Booking', bookingSchema);
