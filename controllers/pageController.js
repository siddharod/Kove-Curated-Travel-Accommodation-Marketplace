const config = require('../config/env');
const Listing = require('../models/Listing');
const catchAsync = require('../utils/catchAsync');
const {
  getRecentlyViewedListings,
  getPersonalizedRecommendations,
} = require('../utils/recommendationService');

exports.home = catchAsync(async (req, res) => {
  const [
    featuredListings,
    trendingListings,
    recentListings,
    recommendedListings,
    recentlyViewed,
    destinationStats,
  ] = await Promise.all([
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
    getPersonalizedRecommendations({ userId: req.user ? req.user._id : null, session: req.session, limit: 4 }),
    getRecentlyViewedListings({ userId: req.user ? req.user._id : null, session: req.session, limit: 4 }),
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
    metaDescription:
      'Discover architect-designed villas, coastal retreats, and boutique cabins on Kove with transparent dynamic pricing and verified hosts.',
    featuredListings,
    trendingListings,
    recentListings,
    recommendedListings,
    recentlyViewed,
    popularDestinations: destinationStats,
    searchParams: {},
  });
});

exports.about = (req, res) => {
  res.render('pages/about', {
    pageTitle: 'About Kove',
    metaDescription: 'Learn how Kove curates boutique hospitality stays with atomic booking reliability and verified hosts.',
  });
};

exports.help = (req, res) => {
  res.render('pages/help', {
    pageTitle: 'Help & Guest Support',
    metaDescription: 'Frequently asked questions about Kove reservations, cancellation policies, and hosting.',
  });
};

exports.privacy = (req, res) => {
  res.render('pages/privacy', { pageTitle: 'Privacy Policy' });
};

exports.terms = (req, res) => {
  res.render('pages/terms', { pageTitle: 'Terms & Conditions' });
};

exports.robots = (req, res) => {
  res.type('text/plain');
  res.send(
    [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /dashboard',
      'Disallow: /messages',
      'Disallow: /profile',
      `Sitemap: ${config.appUrl}/sitemap.xml`,
    ].join('\n')
  );
};

exports.sitemap = catchAsync(async (req, res) => {
  const listings = await Listing.find({ isActive: true }).select('_id updatedAt').lean();
  const baseUrl = config.appUrl;

  const staticPaths = ['/', '/listings', '/about', '/help', '/privacy', '/terms', '/become-host'];
  const urls = [
    ...staticPaths.map((p) => `<url><loc>${baseUrl}${p}</loc><changefreq>weekly</changefreq></url>`),
    ...listings.map(
      (l) =>
        `<url><loc>${baseUrl}/listings/${l._id}</loc><lastmod>${new Date(l.updatedAt).toISOString()}</lastmod><changefreq>daily</changefreq></url>`
    ),
  ];

  res.type('application/xml');
  res.send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>`
  );
});

exports.proxyMapTile = catchAsync(async (req, res) => {
  if (!config.maptilerApiKey) {
    return res.status(404).json({ message: 'Tile proxy is only active when MAPTILER_API_KEY is configured.' });
  }

  const theme = req.params.theme === 'dark' ? 'streets-v2-dark' : 'streets-v2';
  const z = Number(req.params.z);
  const x = Number(req.params.x);
  const y = Number(String(req.params.y).replace(/\.(png|jpg|webp)$/i, ''));

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < 0 ||
    z > 19 ||
    x < 0 ||
    y < 0 ||
    x >= 2 ** z ||
    y >= 2 ** z
  ) {
    return res.status(400).json({ message: 'Invalid tile coordinates.' });
  }

  const tileUrl = `https://api.maptiler.com/maps/${theme}/256/${z}/${x}/${y}.png?key=${encodeURIComponent(config.maptilerApiKey)}`;
  const upstream = await fetch(tileUrl);
  if (!upstream.ok) {
    return res.status(upstream.status).end();
  }

  const buffer = Buffer.from(await upstream.arrayBuffer());
  res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.send(buffer);
});
