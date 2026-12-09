const rateLimit = require('express-rate-limit');
const config = require('../config/env');

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: 'Too many requests from this IP. Please slow down and try again shortly.',
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  handler: (req, res) => {
    if (req.xhr || (req.headers.accept && req.headers.accept.includes('application/json'))) {
      return res.status(429).json({
        status: 'fail',
        message: 'Too many authentication attempts. Please wait 15 minutes and try again.',
      });
    }
    req.flash('error', 'Too many authentication attempts. Please wait 15 minutes and try again.');
    return res.status(429).redirect(req.originalUrl.includes('register') ? '/register' : '/login');
  },
});

const writeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
});

module.exports = { generalLimiter, authLimiter, writeLimiter };

