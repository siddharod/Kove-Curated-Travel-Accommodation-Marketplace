const mongoose = require('mongoose');

const { Schema } = mongoose;

const propertyReportSchema = new Schema(
  {
    listing: {
      type: Schema.Types.ObjectId,
      ref: 'Listing',
      required: true,
      index: true,
    },
    reporter: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    reason: {
      type: String,
      enum: [
        'misleading_info',
        'suspicious_listing',
        'inappropriate_images',
        'incorrect_location',
        'potential_scam',
        'suspicious_activity',
      ],
      required: true,
    },
    description: {
      type: String,
      required: [true, 'Please describe the issue'],
      trim: true,
      minlength: 10,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['open', 'reviewing', 'resolved', 'dismissed'],
      default: 'open',
      index: true,
    },
    resolutionNotes: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    reviewedBy: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

propertyReportSchema.index({ listing: 1, reporter: 1, status: 1 });

module.exports = mongoose.model('PropertyReport', propertyReportSchema);

