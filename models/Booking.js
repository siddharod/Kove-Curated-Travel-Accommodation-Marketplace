const mongoose = require('mongoose');
const crypto = require('crypto');

const { Schema } = mongoose;

const bookingSchema = new Schema(
  {
    guest: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'Listing',
      required: true,
      index: true,
    },
    host: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    checkIn: {
      type: Date,
      required: [true, 'Check-in date is required'],
    },
    checkOut: {
      type: Date,
      required: [true, 'Check-out date is required'],
    },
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
    serviceFee: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [1, 'Total amount must be positive'],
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
    cancelledAt: {
      type: Date,
      default: null,
    },
    cancelledBy: {
      type: String,
      enum: ['guest', 'host', null],
      default: null,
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

