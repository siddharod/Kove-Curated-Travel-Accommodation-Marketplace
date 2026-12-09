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

const uploadListingImages = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 8,
  },
}).array('images', 8);

const uploadAvatarImage = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    fileSize: 3 * 1024 * 1024, // 3 MB avatar
    files: 1,
  },
}).single('avatar');

module.exports = {
  uploadListingImages,
  uploadAvatarImage,
};

