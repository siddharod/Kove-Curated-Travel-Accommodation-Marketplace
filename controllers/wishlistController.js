const Listing = require('../models/Listing');
const Wishlist = require('../models/Wishlist');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { wantsJson } = require('../middleware/auth');

exports.index = catchAsync(async (req, res) => {
  const items = await Wishlist.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .populate({
      path: 'listing',
      match: { isActive: true },
      populate: { path: 'host', select: 'fullName isVerifiedHost' },
    })
    .lean();

  const savedListings = items.filter((item) => item.listing).map((item) => item.listing);

  res.render('dashboards/wishlist', {
    pageTitle: 'Your Saved Stays',
    savedListings,
  });
});

exports.toggle = catchAsync(async (req, res, next) => {
  const listingId = req.params.listingId;
  const listing = await Listing.findById(listingId);
  if (!listing || !listing.isActive) {
    return next(new AppError('Property listing not found.', 404));
  }

  const existing = await Wishlist.findOne({ user: req.user._id, listing: listing._id });
  let saved = false;

  if (existing) {
    await Wishlist.deleteOne({ _id: existing._id });
    saved = false;
  } else {
    try {
      await Wishlist.create({ user: req.user._id, listing: listing._id });
      saved = true;
    } catch (err) {
      if (err.code === 11000) {
        saved = true;
      } else {
        throw err;
      }
    }
  }

  const count = await Wishlist.countDocuments({ user: req.user._id });

  if (wantsJson(req)) {
    return res.json({
      status: 'success',
      saved,
      count,
      message: saved ? 'Saved to your wishlist.' : 'Removed from your wishlist.',
    });
  }

  req.flash('success', saved ? 'Added to your wishlist.' : 'Removed from your wishlist.');
  return res.redirect(req.get('Referer') || `/listings/${listing._id}`);
});

