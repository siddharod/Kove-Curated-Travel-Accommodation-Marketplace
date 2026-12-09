const multer = require('multer');
const config = require('../config/env');
const AppError = require('../utils/AppError');
const { wantsJson } = require('./auth');

function notFoundHandler(req, res, next) {
  if (wantsJson(req)) {
    return res.status(404).json({
      status: 'fail',
      message: `Route ${req.originalUrl} not found.`,
    });
  }
  return res.status(404).render('pages/404', {
    pageTitle: 'Page not found',
  });
}

function normalizeError(err) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return new AppError('One or more uploaded images exceed the 5 MB limit.', 400);
    }
    if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
      return new AppError('Too many images uploaded. Maximum 8 images per request.', 400);
    }
    return new AppError(err.message || 'File upload error.', 400);
  }

  if (err.name === 'CastError') {
    return new AppError('The requested resource identifier is invalid.', 400);
  }

  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors || {}).map((e) => e.message);
    return new AppError(messages.join(' ') || 'Validation failed.', 400);
  }

  if (err.code === 11000) {
    const duplicateFields = Object.keys(err.keyPattern || {});
    if (duplicateFields.includes('email')) {
      return new AppError('An account with that email address already exists.', 409);
    }
    if (duplicateFields.includes('dateKey')) {
      return new AppError('Those dates were just booked by another guest. Please choose different dates.', 409);
    }
    if (duplicateFields.includes('booking')) {
      return new AppError('You have already submitted a review for this stay.', 409);
    }
    return new AppError('Duplicate entry detected.', 409);
  }

  return err;
}

// eslint-disable-next-line no-unused-vars
function globalErrorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);
  const statusCode = normalized.statusCode || 500;
  const isOperational = Boolean(normalized.isOperational);

  if (!config.isTest) {
    if (statusCode >= 500) {
      console.error('SERVER ERROR:', err);
    }
  }

  const safeMessage =
    statusCode >= 500 && config.isProduction && !isOperational
      ? 'Something went wrong on our side. Please try again in a moment.'
      : normalized.message || 'An unexpected error occurred.';

  if (wantsJson(req)) {
    return res.status(statusCode).json({
      status: statusCode >= 500 ? 'error' : 'fail',
      message: safeMessage,
    });
  }

  // For standard form submissions, show error page gracefully without leaking internals
  if (statusCode === 404) {
    return res.status(404).render('pages/404', {
      pageTitle: 'Page not found',
      errorMessage: safeMessage,
    });
  }

  return res.status(statusCode).render('pages/error', {
    pageTitle: statusCode >= 500 ? 'Server Error' : 'Action Failed',
    statusCode,
    errorMessage: safeMessage,
    stackTrace: !config.isProduction ? err.stack : null,
  });
}

module.exports = {
  notFoundHandler,
  globalErrorHandler,
};

