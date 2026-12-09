const mongoose = require('mongoose');

const { Schema } = mongoose;

/**
 * Atomic per-night lock collection.
 * The unique compound index on (listing, dateKey) guarantees that even under
 * concurrent requests or standalone MongoDB instances, two bookings cannot
 * reserve overlapping nights for the same property.
 */
const bookedDateSchema = new Schema(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'Listing',
      required: true,
    },
    dateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD'],
    },
    booking: {
      type: Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

bookedDateSchema.index({ listing: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model('BookedDate', bookedDateSchema);

