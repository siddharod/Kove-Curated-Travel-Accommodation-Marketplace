const Joi = require('joi');
const AppError = require('../utils/AppError');
const { wantsJson } = require('./auth');
const { CATEGORIES, PROPERTY_TYPES, AMENITIES } = require('../utils/constants');

const registerSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(80).required().messages({
    'string.min': 'Full name must be at least 2 characters.',
    'string.empty': 'Full name is required.',
  }),
  email: Joi.string().trim().email().lowercase().required().messages({
    'string.email': 'Please enter a valid email address.',
    'string.empty': 'Email address is required.',
  }),
  password: Joi.string().min(8).max(72).required().messages({
    'string.min': 'Password must be at least 8 characters.',
    'string.empty': 'Password is required.',
  }),
  confirmPassword: Joi.string().valid(Joi.ref('password')).required().messages({
    'any.only': 'Passwords do not match.',
    'any.required': 'Please confirm your password.',
  }),
  accountType: Joi.string().valid('guest', 'host').default('guest'),
  _csrf: Joi.string().optional(),
});

const loginSchema = Joi.object({
  email: Joi.string().trim().email().lowercase().required().messages({
    'string.email': 'Please enter a valid email address.',
    'string.empty': 'Email address is required.',
  }),
  password: Joi.string().required().messages({
    'string.empty': 'Password is required.',
  }),
  _csrf: Joi.string().optional(),
});

const profileUpdateSchema = Joi.object({
  fullName: Joi.string().trim().min(2).max(80).required(),
  phone: Joi.string().trim().max(30).allow('').optional(),
  location: Joi.string().trim().max(100).allow('').optional(),
  bio: Joi.string().trim().max(500).allow('').optional(),
  _csrf: Joi.string().optional(),
});

const listingSchema = Joi.object({
  title: Joi.string().trim().min(5).max(120).required(),
  description: Joi.string().trim().min(20).max(3000).required(),
  country: Joi.string().trim().min(2).max(80).required(),
  city: Joi.string().trim().min(2).max(80).required(),
  address: Joi.string().trim().min(3).max(160).required(),
  exactAddress: Joi.string().trim().max(200).allow('').optional(),
  pricePerNight: Joi.number().min(10).max(50000).required(),
  category: Joi.string()
    .valid(...CATEGORIES)
    .required(),
  propertyType: Joi.string()
    .valid(...PROPERTY_TYPES)
    .required(),
  maxGuests: Joi.number().integer().min(1).max(20).required(),
  bedrooms: Joi.number().integer().min(0).max(20).required(),
  bathrooms: Joi.number().min(0.5).max(20).required(),
  amenities: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().valid(...AMENITIES)),
      Joi.string().valid(...AMENITIES)
    )
    .optional(),
  lat: Joi.number().min(-90).max(90).required(),
  lng: Joi.number().min(-180).max(180).required(),
  removeImages: Joi.alternatives()
    .try(Joi.array().items(Joi.string()), Joi.string())
    .optional(),
  _csrf: Joi.string().optional(),
});

const bookingSchema = Joi.object({
  checkIn: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .required()
    .messages({
      'string.pattern.base': 'Check-in date must be in YYYY-MM-DD format.',
      'any.required': 'Check-in date is required.',
    }),
  checkOut: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .required()
    .messages({
      'string.pattern.base': 'Check-out date must be in YYYY-MM-DD format.',
      'any.required': 'Check-out date is required.',
    }),
  guestsCount: Joi.number().integer().min(1).max(20).required(),
  specialRequests: Joi.string().trim().max(500).allow('').optional(),
  _csrf: Joi.string().optional(),
});

const reviewSchema = Joi.object({
  bookingId: Joi.string().hex().length(24).optional(),
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().min(10).max(1200).required().messages({
    'string.min': 'Please write at least 10 characters in your review.',
    'string.max': 'Review cannot exceed 1200 characters.',
  }),
  _csrf: Joi.string().optional(),
});

const searchQuerySchema = Joi.object({
  destination: Joi.string().trim().max(100).allow('').optional(),
  checkIn: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow('')
    .optional(),
  checkOut: Joi.string()
    .pattern(/^\d{4}-\d{2}-\d{2}$/)
    .allow('')
    .optional(),
  guests: Joi.number().integer().min(1).max(20).allow('').optional(),
  minPrice: Joi.number().min(0).max(50000).allow('').optional(),
  maxPrice: Joi.number().min(0).max(50000).allow('').optional(),
  category: Joi.string()
    .valid(...CATEGORIES, '')
    .optional(),
  propertyType: Joi.string()
    .valid(...PROPERTY_TYPES, '')
    .optional(),
  minRating: Joi.number().min(0).max(5).allow('').optional(),
  amenities: Joi.alternatives()
    .try(
      Joi.array().items(Joi.string().valid(...AMENITIES)),
      Joi.string().valid(...AMENITIES, '')
    )
    .optional(),
  sort: Joi.string()
    .valid('newest', 'price_asc', 'price_desc', 'rating_desc', '')
    .optional(),
  page: Joi.number().integer().min(1).max(500).allow('').optional(),
});

function validateBody(schema, redirectOnFail = null) {
  return (req, res, next) => {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    });
    if (error) {
      const msg = error.details.map((d) => d.message).join(' ');
      if (wantsJson(req)) {
        return res.status(400).json({ status: 'fail', message: msg });
      }
      if (redirectOnFail) {
        req.flash('error', msg);
        return res.redirect(typeof redirectOnFail === 'function' ? redirectOnFail(req) : redirectOnFail);
      }
      return next(new AppError(msg, 400, error.details));
    }
    req.body = value;
    return next();
  };
}

module.exports = {
  registerSchema,
  loginSchema,
  profileUpdateSchema,
  listingSchema,
  bookingSchema,
  reviewSchema,
  searchQuerySchema,
  validateBody,
};

