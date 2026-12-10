const multer = require('multer');
const path = require('path');
const AppError = require('../utils/AppError');

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
]);

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']);

const ALLOWED_DOC_MIME_TYPES = new Set([
  ...ALLOWED_MIME_TYPES,
  'application/pdf',
]);
const ALLOWED_DOC_EXTENSIONS = new Set([
  ...ALLOWED_EXTENSIONS,
  '.pdf',
]);

const storage = multer.memoryStorage();

function imageFileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new AppError('Only JPG, JPEG, PNG, WebP, and AVIF image files are allowed.', 400),
      false
    );
  }
  return cb(null, true);
}

function verificationDocFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_DOC_MIME_TYPES.has(file.mimetype) || !ALLOWED_DOC_EXTENSIONS.has(ext)) {
    return cb(
      new AppError('Verification document must be JPG, PNG, WebP, or PDF.', 400),
      false
    );
  }
  return cb(null, true);
}

const uploadListingImages = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 8,
  },
}).array('images', 8);

const uploadAvatarImage = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 3 * 1024 * 1024,
    files: 1,
  },
}).single('avatar');

const uploadVerificationDocument = multer({
  storage,
  fileFilter: verificationDocFilter,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
}).single('document');

const uploadSupportAttachments = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 4 * 1024 * 1024,
    files: 3,
  },
}).array('attachments', 3);

module.exports = {
  uploadListingImages,
  uploadAvatarImage,
  uploadVerificationDocument,
  uploadSupportAttachments,
};
