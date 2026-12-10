const path = require('path');
const express = require('express');
const ejsMate = require('ejs-mate');
const session = require('express-session');
const MongoStore = require('connect-mongo');
const flash = require('connect-flash');
const passport = require('passport');
const helmet = require('helmet');
const methodOverride = require('method-override');

const config = require('./config/env');
const configurePassport = require('./config/passport');
const { noSqlSanitize } = require('./middleware/sanitize');
const { ensureCsrfToken } = require('./middleware/csrf');
const { generalLimiter } = require('./middleware/rateLimiter');
const { attachLocals } = require('./middleware/auth');
const { notFoundHandler, globalErrorHandler } = require('./middleware/errorHandler');

const pageRoutes = require('./routes/pages');
const authRoutes = require('./routes/auth');
const listingRoutes = require('./routes/listings');
const bookingRoutes = require('./routes/bookings');
const wishlistRoutes = require('./routes/wishlists');
const dashboardRoutes = require('./routes/dashboards');
const messageRoutes = require('./routes/messages');
const notificationRoutes = require('./routes/notifications');
const supportRoutes = require('./routes/support');
const adminRoutes = require('./routes/admin');

function createApp(options = {}) {
  const app = express();
  const mongoUrl = options.mongodbUri || config.mongodbUri;

  if (config.isProduction) {
    app.set('trust proxy', 1);
  }

  app.engine('ejs', ejsMate);
  app.set('view engine', 'ejs');
  app.set('views', path.join(__dirname, 'views'));

  app.use(
    helmet({
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://cdn.jsdelivr.net',
            'https://fonts.googleapis.com',
            'https://unpkg.com',
          ],
          fontSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://fonts.gstatic.com'],
          imgSrc: [
            "'self'",
            'data:',
            'blob:',
            'https://res.cloudinary.com',
            'https://images.unsplash.com',
            'https://plus.unsplash.com',
            'https://*.basemaps.cartocdn.com',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
            'https://unpkg.com',
          ],
          connectSrc: [
            "'self'",
            'ws:',
            'wss:',
            'https://*.basemaps.cartocdn.com',
            'https://tile.openstreetmap.org',
            'https://*.tile.openstreetmap.org',
          ],
          objectSrc: ["'none'"],
          upgradeInsecureRequests: config.isProduction ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: false,
    })
  );

  app.use(generalLimiter);
  app.use(express.static(path.join(__dirname, 'public'), { maxAge: config.isProduction ? '7d' : 0 }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(express.json({ limit: '2mb' }));
  app.use(methodOverride('_method'));
  app.use(noSqlSanitize);

  const sessionMiddleware = session({
    name: 'kove.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store:
      options.sessionStore ||
      MongoStore.create({
        mongoUrl,
        ttl: 7 * 24 * 60 * 60,
        touchAfter: 24 * 3600,
      }),
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: config.isProduction,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  });

  app.sessionMiddleware = sessionMiddleware;
  app.use(sessionMiddleware);
  app.use(flash());

  configurePassport(passport);
  app.use(passport.initialize());
  app.use(passport.session());

  app.use(ensureCsrfToken);
  app.use(attachLocals);

  app.get('/health', (_req, res) => {
    res.status(200).json({ status: 'ok', service: 'kove-marketplace' });
  });

  app.use('/', pageRoutes);
  app.use('/', authRoutes);
  app.use('/listings', listingRoutes);
  app.use('/bookings', bookingRoutes);
  app.use('/wishlist', wishlistRoutes);
  app.use('/dashboard', dashboardRoutes);
  app.use('/messages', messageRoutes);
  app.use('/notifications', notificationRoutes);
  app.use('/support', supportRoutes);
  app.use('/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}

module.exports = { createApp };
