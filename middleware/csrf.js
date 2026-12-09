const crypto = require('crypto');
const AppError = require('../utils/AppError');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function ensureCsrfToken(req, res, next) {
  if (!req.session) {
    return next(new AppError('Session store unavailable', 500));
  }

  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  }

  res.locals.csrfToken = req.session.csrfToken;
  return next();
}

function verifyCsrfToken(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) {
    return next();
  }

  const expected = req.session && req.session.csrfToken;
  const provided =
    (req.body && req.body._csrf) ||
    (req.query && req.query._csrf) ||
    req.get('x-csrf-token') ||
    '';

  if (!expected || !provided || typeof provided !== 'string') {
    return next(new AppError('Invalid or missing security token. Please refresh the page and try again.', 403));
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return next(new AppError('Security token verification failed. Please refresh the page and try again.', 403));
  }

  return next();
}

module.exports = { ensureCsrfToken, verifyCsrfToken };

