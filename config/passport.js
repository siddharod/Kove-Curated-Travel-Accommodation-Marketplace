const LocalStrategy = require('passport-local').Strategy;
const User = require('../models/User');

function configurePassport(passport) {
  passport.use(
    new LocalStrategy(
      {
        usernameField: 'email',
        passwordField: 'password',
      },
      async (email, password, done) => {
        try {
          const normalizedEmail = String(email || '').trim().toLowerCase();
          if (!normalizedEmail || !password) {
            return done(null, false, { message: 'Please enter both email and password.' });
          }

          const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
          if (!user) {
            return done(null, false, { message: 'Invalid email or password.' });
          }

          if (user.isSuspended) {
            return done(null, false, {
              message: 'This account has been suspended. Please contact support for assistance.',
            });
          }

          const isMatch = await user.comparePassword(password);
          if (!isMatch) {
            return done(null, false, { message: 'Invalid email or password.' });
          }

          const safeUser = await User.findById(user._id);
          return done(null, safeUser);
        } catch (err) {
          return done(err);
        }
      }
    )
  );

  passport.serializeUser((user, done) => {
    done(null, user._id.toString());
  });

  passport.deserializeUser(async (id, done) => {
    try {
      const user = await User.findById(id);
      if (!user || user.isSuspended) {
        return done(null, false);
      }
      return done(null, user);
    } catch (err) {
      return done(err);
    }
  });
}

module.exports = configurePassport;
