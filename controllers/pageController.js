const Listing = require('../models/Listing');
const catchAsync = require('../utils/catchAsync');

exports.home = catchAsync(async (req, res) => {
  const [featuredListings, trendingListings, recentListings, recommendedListings, destinationStats] =
    await Promise.all([
      Listing.find({ isActive: true, isFeatured: true })
        .sort({ averageRating: -1, createdAt: -1 })
        .limit(8)
        .populate('host', 'fullName isVerifiedHost')
        .lean(),
      Listing.find({ isActive: true })
        .sort({ reviewCount: -1, averageRating: -1 })
        .limit(4)
        .populate('host', 'fullName isVerifiedHost')
        .lean(),
      Listing.find({ isActive: true })
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('host', 'fullName isVerifiedHost')
        .lean(),
      Listing.find({ isActive: true, averageRating: { $gte: 4.5 } })
        .sort({ averageRating: -1, pricePerNight: 1 })
        .limit(4)
        .populate('host', 'fullName isVerifiedHost')
        .lean(),
      Listing.aggregate([
        { $match: { isActive: true } },
        {
          $group: {
            _id: { city: '$city', country: '$country' },
            count: { $sum: 1 },
            minPrice: { $min: '$pricePerNight' },
            coverImage: { $first: { $arrayElemAt: ['$images.url', 0] } },
          },
        },
        { $sort: { count: -1, minPrice: 1 } },
        { $limit: 6 },
      ]),
    ]);

  res.render('pages/home', {
    pageTitle: 'Kove — Curated Stays & Architectural Retreats',
    featuredListings,
    trendingListings,
    recentListings,
    recommendedListings,
    popularDestinations: destinationStats,
    searchParams: {},
  });
});

exports.about = (req, res) => {
  res.render('pages/about', { pageTitle: 'About Kove' });
};

exports.help = (req, res) => {
  res.render('pages/help', { pageTitle: 'Help & Guest Support' });
};

exports.privacy = (req, res) => {
  res.render('pages/privacy', { pageTitle: 'Privacy Policy' });
};

exports.terms = (req, res) => {
  res.render('pages/terms', { pageTitle: 'Terms & Conditions' });
};

