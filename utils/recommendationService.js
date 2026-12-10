const Listing = require('../models/Listing');
const RecentlyViewed = require('../models/RecentlyViewed');
const Wishlist = require('../models/Wishlist');

async function recordPropertyView({ userId, listingId, session }) {
  if (userId) {
    await RecentlyViewed.findOneAndUpdate(
      { user: userId, listing: listingId },
      { $set: { viewedAt: new Date() } },
      { upsert: true, new: true }
    );
  } else if (session) {
    const current = Array.isArray(session.recentlyViewedIds) ? session.recentlyViewedIds : [];
    const filtered = current.filter((id) => String(id) !== String(listingId));
    filtered.unshift(String(listingId));
    session.recentlyViewedIds = filtered.slice(0, 10);
  }
}

async function getRecentlyViewedListings({ userId, session, limit = 6, excludeId = null }) {
  if (userId) {
    const records = await RecentlyViewed.find({
      user: userId,
      ...(excludeId ? { listing: { $ne: excludeId } } : {}),
    })
      .sort({ viewedAt: -1 })
      .limit(limit)
      .populate({
        path: 'listing',
        match: { isActive: true },
        populate: { path: 'host', select: 'fullName isVerifiedHost' },
      })
      .lean();
    return records.filter((r) => r.listing).map((r) => r.listing);
  }

  const ids = (session && Array.isArray(session.recentlyViewedIds) ? session.recentlyViewedIds : [])
    .filter((id) => !excludeId || String(id) !== String(excludeId))
    .slice(0, limit);

  if (ids.length === 0) return [];
  const listings = await Listing.find({ _id: { $in: ids }, isActive: true })
    .populate('host', 'fullName isVerifiedHost')
    .lean();
  const byId = new Map(listings.map((l) => [String(l._id), l]));
  return ids.map((id) => byId.get(String(id))).filter(Boolean);
}

/**
 * Rule-based recommendation engine powered strictly by MongoDB listing & interaction data.
 */
async function getPersonalizedRecommendations({ userId, session, limit = 4 }) {
  const recent = await getRecentlyViewedListings({ userId, session, limit: 8 });
  let wishlistListings = [];
  if (userId) {
    const wl = await Wishlist.find({ user: userId }).populate('listing').limit(8).lean();
    wishlistListings = wl.filter((w) => w.listing && w.listing.isActive).map((w) => w.listing);
  }

  const seedSignals = [...recent, ...wishlistListings];
  const excludeIds = new Set(seedSignals.map((l) => String(l._id)));

  if (seedSignals.length === 0) {
    // Sensible fallback for brand-new users: highest-rated & featured active properties
    return Listing.find({ isActive: true })
      .sort({ averageRating: -1, reviewCount: -1, isFeatured: -1 })
      .limit(limit)
      .populate('host', 'fullName isVerifiedHost')
      .lean();
  }

  const categoryCounts = new Map();
  const amenityCounts = new Map();
  let priceSum = 0;

  for (const item of seedSignals) {
    if (item.category) {
      categoryCounts.set(item.category, (categoryCounts.get(item.category) || 0) + 1);
    }
    priceSum += Number(item.pricePerNight || 250);
    for (const am of item.amenities || []) {
      amenityCounts.set(am, (amenityCounts.get(am) || 0) + 1);
    }
  }

  const avgPrice = priceSum / seedSignals.length;
  const topCategories = [...categoryCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map((e) => e[0]);

  const topAmenities = [...amenityCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map((e) => e[0]);

  const candidates = await Listing.find({
    isActive: true,
    _id: { $nin: [...excludeIds] },
    $or: [
      { category: { $in: topCategories } },
      { pricePerNight: { $gte: Math.round(avgPrice * 0.55), $lte: Math.round(avgPrice * 1.45) } },
      ...(topAmenities.length ? [{ amenities: { $in: topAmenities } }] : []),
    ],
  })
    .populate('host', 'fullName isVerifiedHost')
    .limit(24)
    .lean();

  const scored = candidates
    .map((cand) => {
      let score = Number(cand.averageRating || 3.8) * 10;
      if (topCategories.includes(cand.category)) score += 25;
      const priceDiffRatio = Math.abs(cand.pricePerNight - avgPrice) / Math.max(avgPrice, 1);
      score += Math.max(0, 15 - priceDiffRatio * 15);
      const sharedAmenities = (cand.amenities || []).filter((a) => topAmenities.includes(a)).length;
      score += sharedAmenities * 5;
      return { cand, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.cand);

  if (scored.length >= limit) {
    return scored;
  }

  const extraNeeded = limit - scored.length;
  const alreadyIds = new Set([...excludeIds, ...scored.map((s) => String(s._id))]);
  const fallback = await Listing.find({
    isActive: true,
    _id: { $nin: [...alreadyIds] },
  })
    .sort({ averageRating: -1, reviewCount: -1 })
    .limit(extraNeeded)
    .populate('host', 'fullName isVerifiedHost')
    .lean();

  return [...scored, ...fallback];
}

module.exports = {
  recordPropertyView,
  getRecentlyViewedListings,
  getPersonalizedRecommendations,
};

