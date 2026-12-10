const mongoose = require('mongoose');

const { Schema } = mongoose;

const blockedDateSchema = new Schema(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'Listing',
      required: true,
      index: true,
    },
    dateKey: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD'],
    },
    reason: {
      type: String,
      enum: ['maintenance', 'owner_use', 'seasonal_hold', 'other'],
      default: 'maintenance',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

blockedDateSchema.index({ listing: 1, dateKey: 1 }, { unique: true });

module.exports = mongoose.model('BlockedDate', blockedDateSchema);

