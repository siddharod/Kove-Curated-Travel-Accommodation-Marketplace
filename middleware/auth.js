const Wishlist = require('../models/Wishlist');
const Notification = require('../models/Notification');
const Conversation = require('../models/Conversation');
const AppError = require('../utils/AppError');
const {
  CATEGORY_META,
  AMENITY_ICONS,
  CATEGORIES,
  PROPERTY_TYPES,
  AMENITIES,
  CANCELLATION_POLICIES,
  CURRENCIES,
  REPORT_REASONS,
  SUPPORT_CATEGORIES,
} = require('../utils/constants');
const { formatDateDisplay, formatISODate, formatCurrency } = require('../utils/dateUtils');
const { getExchangeRates, formatMoney } = require('../utils/currencyService');

function wantsJson(req) {
  return (
    req.xhr ||
    (req.headers.accept &&
      req.headers.accept.includes('application/json') &&
      !req.headers.accept.includes('text/html'))
  );
}

async function attachLocals(req, res, next) {
  res.locals.currentUser = req.user || null;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  res.locals.currentPath = req.path;
  res.locals.originalUrl = req.originalUrl;
  res.locals.isProduction = process.env.NODE_ENV === 'production';

  res.locals.CATEGORY_META = CATEGORY_META;
  res.locals.AMENITY_ICONS = AMENITY_ICONS;
  res.locals.CATEGORIES = CATEGORIES;
  res.locals.PROPERTY_TYPES = PROPERTY_TYPES;
  res.locals.AMENITIES = AMENITIES;
  res.locals.CANCELLATION_POLICIES = CANCELLATION_POLICIES;
  res.locals.CURRENCIES = CURRENCIES;
  res.locals.REPORT_REASONS = REPORT_REASONS;
  res.locals.SUPPORT_CATEGORIES = SUPPORT_CATEGORIES;
  res.locals.formatDateDisplay = formatDateDisplay;
  res.locals.formatISODate = formatISODate;
  res.locals.formatCurrency = formatCurrency;

  // Theme & currency preferences
  const sessionTheme = req.session && req.session.theme;
  const userTheme = req.user && req.user.preferences && req.user.preferences.theme;
  res.locals.activeTheme = sessionTheme || userTheme || 'system';

  const sessionCurrency = req.session && req.session.currency;
  const userCurrency = req.user && req.user.preferences && req.user.preferences.currency;
  const activeCurrency = CURRENCIES[sessionCurrency || userCurrency]
    ? sessionCurrency || userCurrency
    : 'USD';

  const fx = await getExchangeRates();
  const config = require('../config/env');
  res.locals.useMapTilerProxy = Boolean(config.maptilerApiKey);
  res.locals.activeCurrency = activeCurrency;
  res.locals.currencyMeta = CURRENCIES[activeCurrency];
  res.locals.exchangeRates = fx.rates;
  res.locals.fxSource = fx.source;
  res.locals.formatPrice = (usdAmount) => formatMoney(usdAmount, activeCurrency, fx.rates);

  if (req.user) {
    try {
      const uid = String(req.user._id);
      const [wishlists, unreadNotificationsCount, userConversations, recentNotifications] =
        await Promise.all([
          Wishlist.find({ user: req.user._id }).select('listing').lean(),
          Notification.countDocuments({ recipient: req.user._id, isRead: false }),
          Conversation.find({ participants: req.user._id }).select('unreadCounts').lean(),
          Notification.find({ recipient: req.user._id })
            .sort({ createdAt: -1 })
            .limit(6)
            .lean(),
        ]);

      res.locals.wishlistIds = new Set(wishlists.map((w) => String(w.listing)));
      res.locals.unreadNotificationsCount = unreadNotificationsCount;
      res.locals.recentNotifications = recentNotifications;
      res.locals.unreadMessagesCount = userConversations.reduce((sum, conv) => {
        const count =
          conv.unreadCounts && typeof conv.unreadCounts[uid] === 'number'
            ? conv.unreadCounts[uid]
            : 0;
        return sum + count;
      }, 0);
    } catch (_err) {
      res.locals.wishlistIds = new Set();
      res.locals.unreadNotificationsCount = 0;
      res.locals.unreadMessagesCount = 0;
      res.locals.recentNotifications = [];
    }
  } else {
    res.locals.wishlistIds = new Set();
    res.locals.unreadNotificationsCount = 0;
    res.locals.unreadMessagesCount = 0;
    res.locals.recentNotifications = [];
  }

  next();
}

function requireAuth(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated() && !req.user.isSuspended) {
    return next();
  }

  if (wantsJson(req)) {
    return res.status(401).json({
      status: 'fail',
      message: 'Please sign in to continue.',
    });
  }

  if (req.method === 'GET') {
    req.session.returnTo = req.originalUrl;
  } else if (req.get('Referer')) {
    req.session.returnTo = req.get('Referer');
  }

  req.flash('error', 'Please sign in to access that page.');
  return res.redirect('/login');
}

function requireGuestOnly(req, res, next) {
  if (req.isAuthenticated && req.isAuthenticated()) {
    return res.redirect('/');
  }
  return next();
}

function requireHost(req, res, next) {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return requireAuth(req, res, next);
  }
  if (!req.user.isHost()) {
    if (wantsJson(req)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Host access is required. Activate hosting from your account to continue.',
      });
    }
    req.flash('error', 'Activate hosting on your profile to list properties and manage reservations.');
    return res.redirect('/become-host');
  }
  return next();
}

function requireAdmin(req, res, next) {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return requireAuth(req, res, next);
  }
  if (!req.user.isAdmin()) {
    if (wantsJson(req)) {
      return res.status(403).json({
        status: 'fail',
        message: 'Administrator privileges are required.',
      });
    }
    return next(new AppError('You do not have permission to access the admin console.', 403));
  }
  return next();
}

function verifyListingOwnership(ListingModel) {
  return async (req, _res, next) => {
    try {
      const listing = await ListingModel.findById(req.params.id).select('+exactAddress');
      if (!listing) {
        return next(new AppError('Property listing not found.', 404));
      }
      if (!req.user || String(listing.host) !== String(req.user._id)) {
        return next(new AppError('You do not have permission to modify this property.', 403));
      }
      req.listing = listing;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

function verifyReviewOwnership(ReviewModel) {
  return async (req, _res, next) => {
    try {
      const review = await ReviewModel.findById(req.params.reviewId);
      if (!review) {
        return next(new AppError('Review not found.', 404));
      }
      if (!req.user || String(review.author) !== String(req.user._id)) {
        return next(new AppError('You can only edit or delete your own reviews.', 403));
      }
      req.review = review;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

module.exports = {
  wantsJson,
  attachLocals,
  requireAuth,
  requireGuestOnly,
  requireHost,
  requireAdmin,
  verifyListingOwnership,
  verifyReviewOwnership,
};
