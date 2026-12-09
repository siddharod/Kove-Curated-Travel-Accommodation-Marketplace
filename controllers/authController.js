const passport = require('passport');
const User = require('../models/User');
const catchAsync = require('../utils/catchAsync');
const cloudinaryService = require('../utils/cloudinaryService');
const { wantsJson } = require('../middleware/auth');

function getSafeRedirectUrl(rawUrl, fallback = '/') {
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  // Prevent open redirect attacks: allow only relative paths starting with single /
  if (rawUrl.startsWith('/') && !rawUrl.startsWith('//')) {
    return rawUrl;
  }
  return fallback;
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
      return res.status(409).json({ status: 'fail', message: 'An account with that email address already exists.' });
    }
    req.flash('error', 'An account with that email address already exists.');
    return res.redirect('/register');
  }

  const passwordHash = await User.hashPassword(password);
  const roles = accountType === 'host' ? ['guest', 'host'] : ['guest'];

  const user = await User.create({
    fullName,
    email,
    passwordHash,
    roles,
  });

  req.login(user, (err) => {
    if (err) return next(err);
    req.flash('success', `Welcome to Kove, ${user.fullName}! Your account has been created.`);
    if (user.isHost()) {
      return res.redirect('/dashboard/host');
    }
    return res.redirect('/');
  });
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
      req.flash('success', `Welcome back, ${user.fullName}.`);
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

