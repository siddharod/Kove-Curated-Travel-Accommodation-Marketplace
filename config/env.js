const dotenv = require('dotenv');

dotenv.config();

const nodeEnv = process.env.NODE_ENV || 'development';
const isProduction = nodeEnv === 'production';
const isTest = nodeEnv === 'test';

if (isProduction) {
  const requiredVars = ['MONGODB_URI', 'SESSION_SECRET'];
  const missing = requiredVars.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  }
  if (process.env.SESSION_SECRET.length < 32) {
    throw new Error('SESSION_SECRET must be at least 32 characters in production.');
  }
}

const config = {
  nodeEnv,
  isProduction,
  isTest,
  port: Number(process.env.PORT) || 3000,
  appUrl: process.env.APP_URL || `http://localhost:${Number(process.env.PORT) || 3000}`,
  mongodbUri:
    process.env.MONGODB_URI ||
    (isTest ? 'mongodb://127.0.0.1:27017/kove_marketplace_test' : 'mongodb://127.0.0.1:27017/kove_marketplace'),
  sessionSecret:
    process.env.SESSION_SECRET || 'kove_dev_only_session_secret_change_before_production_2026',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'kove_listings',
  },
  email: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.EMAIL_FROM || 'Kove Stays <no-reply@kove.travel>',
  },
  fxApiUrl: process.env.FX_API_URL || 'https://api.frankfurter.app/latest?from=USD',
  maptilerApiKey: process.env.MAPTILER_API_KEY || '',
};

module.exports = config;
