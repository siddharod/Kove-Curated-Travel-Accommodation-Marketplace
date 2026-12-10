const mongoose = require('mongoose');
const { CATEGORIES, PROPERTY_TYPES, AMENITIES } = require('../utils/constants');

const { Schema } = mongoose;

const imageSchema = new Schema(
  {
    url: { type: String, required: true, trim: true },
    publicId: { type: String, required: true, trim: true },
    caption: { type: String, trim: true, maxlength: 140, default: '' },
  },
  { _id: true }
);

const seasonalRateSchema = new Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    startDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    endDate: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    nightlyPrice: { type: Number, required: true, min: 10, max: 50000 },
  },
  { _id: true }
);

const specialDateRateSchema = new Schema(
  {
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    nightlyPrice: { type: Number, required: true, min: 10, max: 50000 },
    label: { type: String, trim: true, maxlength: 60, default: 'Special rate' },
  },
  { _id: true }
);

const listingSchema = new Schema(
  {
    title: {
      type: String,
      required: [true, 'Listing title is required'],
      trim: true,
      minlength: [5, 'Title must be at least 5 characters'],
      maxlength: [120, 'Title cannot exceed 120 characters'],
    },
    description: {
      type: String,
      required: [true, 'Listing description is required'],
      trim: true,
      minlength: [20, 'Description must be at least 20 characters'],
      maxlength: [3000, 'Description cannot exceed 3000 characters'],
    },
    country: {
      type: String,
      required: [true, 'Country is required'],
      trim: true,
      maxlength: [80, 'Country cannot exceed 80 characters'],
    },
    city: {
      type: String,
      required: [true, 'City is required'],
      trim: true,
      maxlength: [80, 'City cannot exceed 80 characters'],
    },
    address: {
      type: String,
      required: [true, 'Approximate neighborhood or area is required'],
      trim: true,
      maxlength: [160, 'Area label cannot exceed 160 characters'],
    },
    exactAddress: {
      type: String,
      trim: true,
      maxlength: [200, 'Exact address cannot exceed 200 characters'],
      select: false,
      default: '',
    },
    pricePerNight: {
      type: Number,
      required: [true, 'Price per night is required'],
      min: [10, 'Minimum price per night is $10'],
      max: [50000, 'Maximum price per night is $50,000'],
    },
    weekendSurchargePercent: {
      type: Number,
      default: 0,
      min: [0, 'Weekend surcharge cannot be negative'],
      max: [100, 'Weekend surcharge cannot exceed 100%'],
    },
    taxRatePercent: {
      type: Number,
      default: 0,
      min: [0, 'Tax rate cannot be negative'],
      max: [30, 'Tax rate cannot exceed 30%'],
    },
    seasonalRates: {
      type: [seasonalRateSchema],
      default: [],
    },
    specialDateRates: {
      type: [specialDateRateSchema],
      default: [],
    },
    minNights: {
      type: Number,
      default: 1,
      min: [1, 'Minimum stay must be at least 1 night'],
      max: [30, 'Minimum stay cannot exceed 30 nights'],
    },
    maxNights: {
      type: Number,
      default: 60,
      min: [1, 'Maximum stay must be at least 1 night'],
      max: [180, 'Maximum stay cannot exceed 180 nights'],
    },
    cancellationPolicy: {
      type: String,
      enum: ['flexible', 'moderate', 'strict'],
      default: 'moderate',
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: { values: CATEGORIES, message: 'Invalid property category' },
      index: true,
    },
    propertyType: {
      type: String,
      required: [true, 'Property type is required'],
      enum: { values: PROPERTY_TYPES, message: 'Invalid property type' },
      index: true,
    },
    maxGuests: {
      type: Number,
      required: [true, 'Maximum guests capacity is required'],
      min: [1, 'At least 1 guest must be allowed'],
      max: [20, 'Maximum guests cannot exceed 20'],
    },
    bedrooms: {
      type: Number,
      required: [true, 'Number of bedrooms is required'],
      min: [0, 'Bedrooms cannot be negative'],
      max: [20, 'Bedrooms cannot exceed 20'],
    },
    bathrooms: {
      type: Number,
      required: [true, 'Number of bathrooms is required'],
      min: [0.5, 'At least 0.5 bathrooms required'],
      max: [20, 'Bathrooms cannot exceed 20'],
    },
    amenities: {
      type: [String],
      default: [],
      validate: {
        validator: (arr) => arr.every((item) => AMENITIES.includes(item)),
        message: 'One or more selected amenities are invalid',
      },
    },
    images: {
      type: [imageSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0 && arr.length <= 10,
        message: 'Listing must have between 1 and 10 images',
      },
    },
    geometry: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],
        required: [true, 'Geographic coordinates are required'],
        validate: {
          validator: (coords) =>
            Array.isArray(coords) &&
            coords.length === 2 &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90,
          message: 'Coordinates must be [longitude, latitude] within valid bounds',
        },
      },
    },
    host: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    averageRating: { type: Number, default: 0, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true, index: true },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

listingSchema.virtual('lng').get(function getLng() {
  return this.geometry && Array.isArray(this.geometry.coordinates)
    ? this.geometry.coordinates[0]
    : 0;
});

listingSchema.virtual('lat').get(function getLat() {
  return this.geometry && Array.isArray(this.geometry.coordinates)
    ? this.geometry.coordinates[1]
    : 0;
});

listingSchema.index({
  title: 'text',
  city: 'text',
  country: 'text',
  address: 'text',
  description: 'text',
});
listingSchema.index({ geometry: '2dsphere' });
listingSchema.index({ category: 1, pricePerNight: 1 });
listingSchema.index({ averageRating: -1, reviewCount: -1 });
listingSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Listing', listingSchema);
