const { cloudinary, isCloudinaryConfigured, cloudinaryFolder } = require('../config/cloudinary');
const AppError = require('./AppError');

function uploadBufferToCloudinary(buffer, options = {}) {
  return new Promise((resolve, reject) => {
    if (!isCloudinaryConfigured()) {
      return reject(
        new AppError(
          'Cloudinary image storage is not configured. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET in your .env file.',
          503
        )
      );
    }

    const uploadOptions = {
      folder: options.folder || cloudinaryFolder,
      resource_type: 'image',
      transformation: [{ width: 1600, height: 1200, crop: 'limit', quality: 'auto', fetch_format: 'auto' }],
      ...options,
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (err, result) => {
      if (err || !result) {
        return reject(new AppError('Image upload to Cloudinary failed. Please try again.', 502));
      }
      return resolve({
        url: result.secure_url,
        publicId: result.public_id,
      });
    });

    stream.end(buffer);
  });
}

async function uploadMultipleImages(files = [], folder) {
  if (!Array.isArray(files) || files.length === 0) {
    return [];
  }

  const uploaded = [];
  try {
    for (const file of files) {
      const result = await uploadBufferToCloudinary(file.buffer, { folder });
      uploaded.push(result);
    }
    return uploaded;
  } catch (err) {
    // Rollback any already-uploaded images from this batch on partial failure
    await Promise.allSettled(uploaded.map((img) => deleteCloudinaryImage(img.publicId)));
    throw err;
  }
}

async function deleteCloudinaryImage(publicId) {
  if (!publicId || !isCloudinaryConfigured()) {
    return null;
  }
  // Never attempt to delete curated external seed image IDs
  if (String(publicId).startsWith('seed/')) {
    return null;
  }
  try {
    return await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  } catch (err) {
    console.error(`Failed to delete Cloudinary image ${publicId}:`, err.message);
    return null;
  }
}

async function deleteMultipleCloudinaryImages(images = []) {
  if (!Array.isArray(images) || images.length === 0) return;
  await Promise.allSettled(images.map((img) => deleteCloudinaryImage(img.publicId || img)));
}

module.exports = {
  uploadBufferToCloudinary,
  uploadMultipleImages,
  deleteCloudinaryImage,
  deleteMultipleCloudinaryImages,
};

