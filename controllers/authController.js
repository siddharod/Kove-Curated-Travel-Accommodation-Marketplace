const crypto = require('crypto');
const passport = require('passport');
const config = require('../config/env');
const User = require('../models/User');
const catchAsync = require('../utils/catchAsync');
const cloudinaryService = require('../utils/cloudinaryService');
const { queueTransactionalEmail } = require('../utils/emailService');
const { createNotification } = require('../utils/notificationService');
const { CURRENCIES } = require('../utils/constants');
const { wantsJson } = require('../middleware/auth');

function getSafeRedirectUrl(rawUrl, fallback = '/') {
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return rawUrl;
  }
  return fallback;
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

exports.renderRegister = (req, res) => {
  res.render('users/register', {
    pageTitle: 'Create your Kove account',
    defaultAccountType: req.query.role === 'host' ? 'host' : 'guest',
  });
};

exports.register = catchAsync(async (req, res, next) => {
  const { fullName, email, password, accountType } = req.body;

  const existing = await User.findOne({ email });
  if (existing) {
    if (wantsJson(req)) {
      return res.status(409).json({
        status: 'fail',
        message: 'An account with that email address already exists.',
      });
    }
    req.flash('error', 'An account with that email address already exists.');
    return res.redirect('/register');
  }

  const passwordHash = await User.hashPassword(password);
  const roles = accountType === 'host' ? ['guest', 'host'] : ['guest'];

  const rawVerifyToken = crypto.randomBytes(24).toString('hex');
  const user = await User.create({
    fullName,
    email,
    passwordHash,
    roles,
    emailVerificationTokenHash: hashToken(rawVerifyToken),
    emailVerificationExpires: new Date(Date.now() + 24 * 60 * 60 * 1000),
  });

  queueTransactionalEmail({
    to: user.email,
    template: 'emailVerification',
    payload: {
      fullName: user.fullName,
      verifyUrl: `${config.appUrl}/verify-email/${rawVerifyToken}`,
    },
    idempotencyKey: `verify-${user._id}-${rawVerifyToken}`,
  });

  req.login(user, (err) => {
    if (err) return next(err);
    req.flash(
      'success',
      `Welcome to Kove, ${user.fullName}! Please check your email to verify your address.`
    );
    if (user.isHost()) {
      return res.redirect('/dashboard/host');
    }
    return res.redirect('/');
  });
});

exports.verifyEmail = catchAsync(async (req, res) => {
  const hashed = hashToken(req.params.token);
  const user = await User.findOne({
    emailVerificationTokenHash: hashed,
    emailVerificationExpires: { $gt: new Date() },
  }).select('+emailVerificationTokenHash +emailVerificationExpires');

  if (!user) {
    req.flash('error', 'Email verification link is invalid or has expired.');
    return res.redirect('/');
  }

  user.emailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpires = null;
  await user.save();

  await createNotification({
    recipientId: user._id,
    type: 'account_verification',
    title: 'Email Verified',
    message: 'Your email address has been verified successfully.',
    link: '/profile',
  });

  req.flash('success', 'Your email address is now verified.');
  return res.redirect('/profile');
});

exports.resendVerification = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (user.emailVerified) {
    req.flash('success', 'Your email is already verified.');
    return res.redirect('/profile');
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  user.emailVerificationTokenHash = hashToken(rawToken);
  user.emailVerificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  queueTransactionalEmail({
    to: user.email,
    template: 'emailVerification',
    payload: {
      fullName: user.fullName,
      verifyUrl: `${config.appUrl}/verify-email/${rawToken}`,
    },
    idempotencyKey: `verify-${user._id}-${rawToken}`,
  });

  req.flash('success', 'A fresh verification email has been sent.');
  return res.redirect('/profile');
});

exports.renderForgotPassword = (req, res) => {
  res.render('users/forgot-password', { pageTitle: 'Reset Password' });
};

exports.forgotPassword = catchAsync(async (req, res) => {
  const { email } = req.body;
  const user = await User.findOne({ email: String(email).trim().toLowerCase() });

  if (user && !user.isSuspended) {
    const rawToken = crypto.randomBytes(24).toString('hex');
    user.passwordResetTokenHash = hashToken(rawToken);
    user.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    queueTransactionalEmail({
      to: user.email,
      template: 'passwordReset',
      payload: {
        fullName: user.fullName,
        resetUrl: `${config.appUrl}/reset-password/${rawToken}`,
      },
      idempotencyKey: `pwdreset-${user._id}-${rawToken}`,
    });
  }

  // Generic confirmation regardless of whether email exists (prevents account enumeration)
  req.flash('success', 'If an account matches that email, a password reset link has been sent.');
  return res.redirect('/login');
});

exports.renderResetPassword = catchAsync(async (req, res) => {
  const hashed = hashToken(req.params.token);
  const user = await User.findOne({
    passwordResetTokenHash: hashed,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpires');

  if (!user) {
    req.flash('error', 'Password reset link is invalid or expired.');
    return res.redirect('/forgot-password');
  }

  return res.render('users/reset-password', {
    pageTitle: 'Set New Password',
    token: req.params.token,
  });
});

exports.resetPassword = catchAsync(async (req, res) => {
  const hashed = hashToken(req.params.token);
  const user = await User.findOne({
    passwordResetTokenHash: hashed,
    passwordResetExpires: { $gt: new Date() },
  }).select('+passwordResetTokenHash +passwordResetExpires');

  if (!user) {
    req.flash('error', 'Password reset link is invalid or expired.');
    return res.redirect('/forgot-password');
  }

  user.passwordHash = await User.hashPassword(req.body.password);
  user.passwordResetTokenHash = null;
  user.passwordResetExpires = null;
  await user.save();

  req.flash('success', 'Your password has been updated. Please sign in.');
  return res.redirect('/login');
});

exports.renderLogin = (req, res) => {
  res.render('users/login', {
    pageTitle: 'Sign in to Kove',
  });
};

exports.login = (req, res, next) => {
  const returnTo = getSafeRedirectUrl(req.session.returnTo, '/');

  passport.authenticate('local', (err, user, info) => {
    if (err) return next(err);
    if (!user) {
      const msg = (info && info.message) || 'Invalid email or password.';
      if (wantsJson(req)) {
        return res.status(401).json({ status: 'fail', message: msg });
      }
      req.flash('error', msg);
      return res.redirect('/login');
    }

    req.logIn(user, (loginErr) => {
      if (loginErr) return next(loginErr);
      delete req.session.returnTo;
      if (user.preferences && user.preferences.theme) {
        req.session.theme = user.preferences.theme;
      }
      if (user.preferences && user.preferences.currency) {
        req.session.currency = user.preferences.currency;
      }
      req.flash('success', `Welcome back, ${user.fullName}.`);
      if (user.isAdmin()) {
        return res.redirect(returnTo === '/' ? '/admin' : returnTo);
      }
      return res.redirect(returnTo);
    });
  })(req, res, next);
};

exports.logout = (req, res, next) => {
  req.logout((err) => {
    if (err) return next(err);
    req.flash('success', 'You have been signed out.');
    return res.redirect('/');
  });
};

exports.renderProfile = (req, res) => {
  res.render('users/profile', {
    pageTitle: 'Account & Profile',
    user: req.user,
  });
};

exports.updateProfile = catchAsync(async (req, res) => {
  const { fullName, phone, location, bio } = req.body;
  const user = await User.findById(req.user._id);

  user.fullName = fullName;
  user.phone = phone || '';
  user.location = location || '';
  user.bio = bio || '';

  if (req.file) {
    const uploaded = await cloudinaryService.uploadBufferToCloudinary(req.file.buffer, {
      folder: 'kove_avatars',
      transformation: [{ width: 400, height: 400, crop: 'fill', gravity: 'face', quality: 'auto' }],
    });
    const oldPublicId = user.avatar && user.avatar.publicId;
    user.avatar = uploaded;
    if (oldPublicId) {
      await cloudinaryService.deleteCloudinaryImage(oldPublicId);
    }
  }

  await user.save();
  req.flash('success', 'Your profile details have been updated.');
  return res.redirect('/profile');
});

exports.renderBecomeHost = (req, res) => {
  if (req.user && req.user.isHost()) {
    return res.redirect('/dashboard/host');
  }
  return res.render('users/become-host', {
    pageTitle: 'Become a Host on Kove',
  });
};

exports.activateHostRole = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id);
  if (!user.roles.includes('host')) {
    user.roles.push('host');
    await user.save();
  }
  req.flash('success', 'Host mode enabled! You can now publish and manage properties.');
  return res.redirect('/listings/new');
});

exports.updateThemePreference = catchAsync(async (req, res) => {
  const theme = ['light', 'dark', 'system'].includes(req.body.theme) ? req.body.theme : 'system';
  req.session.theme = theme;

  if (req.user) {
    await User.findByIdAndUpdate(req.user._id, {
      'preferences.theme': theme,
    });
  }

  if (wantsJson(req)) {
    return res.json({ status: 'success', theme });
  }
  return res.redirect(req.get('Referer') || '/');
});

exports.updateCurrencyPreference = catchAsync(async (req, res) => {
  const code = String(req.body.currency || 'USD').toUpperCase();
  const safeCode = CURRENCIES[code] ? code : 'USD';
  req.session.currency = safeCode;

  if (req.user) {
    await User.findByIdAndUpdate(req.user._id, {
      'preferences.currency': safeCode,
    });
  }

  if (wantsJson(req)) {
    return res.json({ status: 'success', currency: safeCode });
  }
  req.flash('success', `Display currency switched to ${safeCode}. Bookings remain settled in USD.`);
  return res.redirect(req.get('Referer') || '/');
});

exports.renderHostVerification = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id);
  res.render('users/verification', {
    pageTitle: 'Host Verification',
    verification: user.hostVerification || { status: 'unverified' },
  });
});

exports.submitHostVerification = catchAsync(async (req, res) => {
  const { documentType } = req.body;
  const allowedTypes = ['passport', 'national_id', 'drivers_license', 'property_deed'];
  if (!allowedTypes.includes(documentType)) {
    req.flash('error', 'Please select a valid verification document type.');
    return res.redirect('/verification');
  }
  if (!req.file) {
    req.flash('error', 'Please attach an identity or property verification document.');
    return res.redirect('/verification');
  }

  const user = await User.findById(req.user._id).select(
    '+hostVerification.documentUrl +hostVerification.documentPublicId'
  );

  const uploaded = await cloudinaryService.uploadBufferToCloudinary(req.file.buffer, {
    folder: 'kove_private_verifications',
    type: 'authenticated',
    resource_type: 'auto',
    transformation: undefined,
  });

  if (user.hostVerification && user.hostVerification.documentPublicId) {
    await cloudinaryService.deleteCloudinaryImage(user.hostVerification.documentPublicId);
  }

  user.hostVerification = {
    status: 'pending',
    documentType,
    documentUrl: uploaded.url,
    documentPublicId: uploaded.publicId,
    rejectionReason: '',
    submittedAt: new Date(),
    reviewedAt: null,
    reviewedBy: null,
  };
  await user.save();

  await createNotification({
    recipientId: user._id,
    type: 'account_verification',
    title: 'Verification Submitted',
    message: 'Your host verification document was received and is awaiting admin review.',
    link: '/verification',
  });

  req.flash('success', 'Verification document submitted securely for admin review.');
  return res.redirect('/verification');
});
