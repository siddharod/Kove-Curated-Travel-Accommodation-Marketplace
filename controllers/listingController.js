const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const BlockedDate = require('../models/BlockedDate');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const PropertyReport = require('../models/PropertyReport');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { searchQuerySchema } = require('../middleware/validate');
const { parseUTCDate, todayUTC, enumerateNights } = require('../utils/dateUtils');
const cloudinaryService = require('../utils/cloudinaryService');
const { recordPropertyView } = require('../utils/recommendationService');
const { wantsJson } = require('../middleware/auth');

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeArrayInput(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.filter(Boolean);
  return [val].filter(Boolean);
}

exports.index = catchAsync(async (req, res) => {
  const { error, value } = searchQuerySchema.validate(req.query, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    req.flash('error', error.details.map((d) => d.message).join(' '));
    return res.redirect('/listings');
  }

  const filter = { isActive: true };
  const activeFilters = [];

  if (value.destination) {
    const regex = new RegExp(escapeRegex(value.destination), 'i');
    filter.$or = [{ city: regex }, { country: regex }, { address: regex }, { title: regex }];
    activeFilters.push(`Destination: ${value.destination}`);
  }

  if (value.category) {
    filter.category = value.category;
    activeFilters.push(`Category: ${value.category}`);
  }

  if (value.propertyType) {
    filter.propertyType = value.propertyType;
    activeFilters.push(`Type: ${value.propertyType}`);
  }

  if (value.guests) {
    filter.maxGuests = { $gte: Number(value.guests) };
    activeFilters.push(`${value.guests}+ guests`);
  }

  const minPrice = value.minPrice !== '' && value.minPrice !== undefined ? Number(value.minPrice) : null;
  const maxPrice = value.maxPrice !== '' && value.maxPrice !== undefined ? Number(value.maxPrice) : null;

  if (minPrice !== null || maxPrice !== null) {
    filter.pricePerNight = {};
    if (minPrice !== null) filter.pricePerNight.$gte = minPrice;
    if (maxPrice !== null) filter.pricePerNight.$lte = maxPrice;
    if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
      req.flash('error', 'Minimum price cannot exceed maximum price.');
      return res.redirect('/listings');
    }
    activeFilters.push(
      `Price: $${minPrice ?? 0} – $${maxPrice !== null ? maxPrice : 'Any'}`
    );
  }

  if (value.minRating) {
    filter.averageRating = { $gte: Number(value.minRating) };
    activeFilters.push(`${value.minRating}+ stars`);
  }

  const amenitiesList = normalizeArrayInput(value.amenities);
  if (amenitiesList.length > 0) {
    filter.amenities = { $all: amenitiesList };
    activeFilters.push(`${amenitiesList.length} amenities`);
  }

  if (value.checkIn || value.checkOut) {
    const start = parseUTCDate(value.checkIn);
    const end = parseUTCDate(value.checkOut);
    const today = todayUTC();

    if (!start || !end) {
      req.flash('error', 'Please select both check-in and check-out dates to check availability.');
      return res.redirect('/listings');
    }
    if (start < today) {
      req.flash('error', 'Check-in date cannot be in the past.');
      return res.redirect('/listings');
    }
    if (end <= start) {
      req.flash('error', 'Check-out date must be after check-in date.');
      return res.redirect('/listings');
    }

    const nights = enumerateNights(start, end);
    const [bookedIds, blockedIds] = await Promise.all([
      BookedDate.distinct('listing', { dateKey: { $in: nights } }),
      BlockedDate.distinct('listing', { dateKey: { $in: nights } }),
    ]);

    const unavailableSet = new Set([...bookedIds.map(String), ...blockedIds.map(String)]);
    if (unavailableSet.size > 0) {
      filter._id = { $nin: [...unavailableSet] };
    }
    activeFilters.push(`${value.checkIn} → ${value.checkOut}`);
  }

  const sortMap = {
    price_asc: { pricePerNight: 1, averageRating: -1 },
    price_desc: { pricePerNight: -1, averageRating: -1 },
    rating_desc: { averageRating: -1, reviewCount: -1 },
    newest: { createdAt: -1 },
  };
  const sortOption = sortMap[value.sort] || { isFeatured: -1, createdAt: -1 };

  const page = Number(value.page) || 1;
  const limit = 12;
  const skip = (page - 1) * limit;

  const [totalCount, listings] = await Promise.all([
    Listing.countDocuments(filter),
    Listing.find(filter)
      .sort(sortOption)
      .skip(skip)
      .limit(limit)
      .populate('host', 'fullName isVerifiedHost')
      .lean(),
  ]);

  const totalPages = Math.max(1, Math.ceil(totalCount / limit));

  const mapMarkers = listings.map((item) => ({
    id: String(item._id),
    title: item.title,
    city: item.city,
    country: item.country,
    pricePerNight: item.pricePerNight,
    displayPrice: res.locals.formatPrice
      ? res.locals.formatPrice(item.pricePerNight)
      : `$${item.pricePerNight}`,
    rating: item.averageRating,
    image: item.images && item.images[0] ? item.images[0].url : '',
    lat: item.geometry && item.geometry.coordinates ? item.geometry.coordinates[1] : 0,
    lng: item.geometry && item.geometry.coordinates ? item.geometry.coordinates[0] : 0,
  }));

  res.render('listings/index', {
    pageTitle: value.destination ? `Stays in ${value.destination}` : 'Explore Stays',
    metaDescription: `Discover ${totalCount} curated residences${value.destination ? ` in ${value.destination}` : ''} on Kove.`,
    listings,
    totalCount,
    currentPage: page,
    totalPages,
    activeFilters,
    mapMarkers,
    searchParams: {
      ...value,
      amenities: amenitiesList,
    },
  });
});

exports.renderNew = (req, res) => {
  res.render('listings/new', {
    pageTitle: 'List Your Property',
  });
};

exports.createListing = catchAsync(async (req, res, next) => {
  if (!req.files || req.files.length === 0) {
    req.flash('error', 'Please upload at least one high-quality property photograph.');
    return res.status(400).redirect('/listings/new');
  }

  let uploadedImages = [];
  try {
    uploadedImages = await cloudinaryService.uploadMultipleImages(req.files);
  } catch (err) {
    req.flash('error', err.message || 'Image upload failed. Please verify Cloudinary configuration.');
    return res.status(err.statusCode || 502).redirect('/listings/new');
  }

  const {
    title,
    description,
    country,
    city,
    address,
    exactAddress,
    pricePerNight,
    weekendSurchargePercent,
    taxRatePercent,
    minNights,
    maxNights,
    cancellationPolicy,
    category,
    propertyType,
    maxGuests,
    bedrooms,
    bathrooms,
    lat,
    lng,
  } = req.body;

  const amenities = normalizeArrayInput(req.body.amenities);

  try {
    const listing = await Listing.create({
      title,
      description,
      country,
      city,
      address,
      exactAddress: exactAddress || '',
      pricePerNight: Number(pricePerNight),
      weekendSurchargePercent: Number(weekendSurchargePercent || 0),
      taxRatePercent: taxRatePercent !== undefined ? Number(taxRatePercent) : 8,
      minNights: Number(minNights || 1),
      maxNights: Number(maxNights || 60),
      cancellationPolicy: cancellationPolicy || 'moderate',
      category,
      propertyType,
      maxGuests: Number(maxGuests),
      bedrooms: Number(bedrooms),
      bathrooms: Number(bathrooms),
      amenities,
      images: uploadedImages,
      geometry: {
        type: 'Point',
        coordinates: [Number(lng), Number(lat)],
      },
      host: req.user._id,
    });

    req.flash('success', 'Your property is now live on Kove!');
    return res.redirect(`/listings/${listing._id}`);
  } catch (err) {
    await cloudinaryService.deleteMultipleCloudinaryImages(uploadedImages);
    return next(err);
  }
});

exports.showListing = catchAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.id).populate(
    'host',
    'fullName avatar location bio isVerifiedHost createdAt'
  );

  if (!listing || !listing.isActive) {
    return next(new AppError('Property listing not found.', 404));
  }

  await recordPropertyView({
    userId: req.user ? req.user._id : null,
    listingId: listing._id,
    session: req.session,
  });

  const [reviews, bookedDates, blockedDates, similarListings] = await Promise.all([
    Review.find({ listing: listing._id })
      .sort({ createdAt: -1 })
      .populate('author', 'fullName avatar location')
      .lean(),
    BookedDate.find({ listing: listing._id }).select('dateKey -_id').lean(),
    BlockedDate.find({ listing: listing._id }).select('dateKey -_id').lean(),
    Listing.find({
      _id: { $ne: listing._id },
      isActive: true,
      $or: [{ category: listing.category }, { country: listing.country }],
    })
      .sort({ averageRating: -1, reviewCount: -1 })
      .limit(4)
      .populate('host', 'fullName isVerifiedHost')
      .lean(),
  ]);

  let eligibleBookingForReview = null;
  let userBookingsForListing = [];
  if (req.user) {
    const now = new Date();
    const completedConfirmed = await Booking.find({
      listing: listing._id,
      guest: req.user._id,
      status: { $in: ['confirmed', 'completed'] },
    })
      .sort({ checkOut: -1 })
      .lean();

    userBookingsForListing = completedConfirmed;
    const reviewedBookingIds = new Set(
      (await Review.find({ listing: listing._id, author: req.user._id }).select('booking').lean()).map(
        (r) => String(r.booking)
      )
    );

    eligibleBookingForReview =
      completedConfirmed.find(
        (b) =>
          (b.status === 'completed' || new Date(b.checkOut) <= now) &&
          !reviewedBookingIds.has(String(b._id))
      ) || null;
  }

  const isOwner = Boolean(req.user && String(listing.host._id) === String(req.user._id));
  const unavailableDateKeys = [
    ...new Set([
      ...bookedDates.map((d) => d.dateKey),
      ...blockedDates.map((d) => d.dateKey),
    ]),
  ];

  res.render('listings/show', {
    pageTitle: `${listing.title} · ${listing.city}`,
    metaDescription: listing.description.slice(0, 155),
    ogImage: listing.images && listing.images[0] ? listing.images[0].url : '',
    listing,
    reviews,
    bookedDateKeys: unavailableDateKeys,
    similarListings,
    isOwner,
    eligibleBookingForReview,
    userBookingsForListing,
  });
});

exports.renderEdit = (req, res) => {
  res.render('listings/edit', {
    pageTitle: `Edit ${req.listing.title}`,
    listing: req.listing,
  });
};

exports.updateListing = catchAsync(async (req, res, next) => {
  const listing = req.listing;
  const removeIds = new Set(normalizeArrayInput(req.body.removeImages));

  const remainingImages = listing.images.filter(
    (img) => !removeIds.has(String(img._id)) && !removeIds.has(img.publicId)
  );
  const removedImages = listing.images.filter(
    (img) => removeIds.has(String(img._id)) || removeIds.has(img.publicId)
  );

  const incomingFiles = req.files || [];
  if (remainingImages.length + incomingFiles.length === 0) {
    req.flash('error', 'A listing must keep at least one photograph.');
    return res.status(400).redirect(`/listings/${listing._id}/edit`);
  }

  if (remainingImages.length + incomingFiles.length > 10) {
    req.flash('error', 'A listing can have at most 10 photographs.');
    return res.status(400).redirect(`/listings/${listing._id}/edit`);
  }

  let newUploaded = [];
  if (incomingFiles.length > 0) {
    try {
      newUploaded = await cloudinaryService.uploadMultipleImages(incomingFiles);
    } catch (err) {
      req.flash('error', err.message || 'Image upload failed.');
      return res.status(err.statusCode || 502).redirect(`/listings/${listing._id}/edit`);
    }
  }

  listing.title = req.body.title;
  listing.description = req.body.description;
  listing.country = req.body.country;
  listing.city = req.body.city;
  listing.address = req.body.address;
  listing.exactAddress = req.body.exactAddress || '';
  listing.pricePerNight = Number(req.body.pricePerNight);
  listing.weekendSurchargePercent = Number(req.body.weekendSurchargePercent || 0);
  listing.taxRatePercent = req.body.taxRatePercent !== undefined ? Number(req.body.taxRatePercent) : 8;
  listing.minNights = Number(req.body.minNights || 1);
  listing.maxNights = Number(req.body.maxNights || 60);
  listing.cancellationPolicy = req.body.cancellationPolicy || 'moderate';
  listing.category = req.body.category;
  listing.propertyType = req.body.propertyType;
  listing.maxGuests = Number(req.body.maxGuests);
  listing.bedrooms = Number(req.body.bedrooms);
  listing.bathrooms = Number(req.body.bathrooms);
  listing.amenities = normalizeArrayInput(req.body.amenities);
  listing.geometry = {
    type: 'Point',
    coordinates: [Number(req.body.lng), Number(req.body.lat)],
  };
  listing.images = [...remainingImages, ...newUploaded];

  try {
    await listing.save();
    if (removedImages.length > 0) {
      await cloudinaryService.deleteMultipleCloudinaryImages(removedImages);
    }
    req.flash('success', 'Property details updated successfully.');
    return res.redirect(`/listings/${listing._id}`);
  } catch (err) {
    await cloudinaryService.deleteMultipleCloudinaryImages(newUploaded);
    return next(err);
  }
});

exports.deleteListing = catchAsync(async (req, res) => {
  const listing = req.listing;
  const today = todayUTC();

  const activeBookingsCount = await Booking.countDocuments({
    listing: listing._id,
    status: 'confirmed',
    checkOut: { $gt: today },
  });

  if (activeBookingsCount > 0) {
    req.flash(
      'error',
      `Cannot delete "${listing.title}" while it has ${activeBookingsCount} upcoming or active confirmed reservation(s). Cancel those reservations first.`
    );
    return res.status(409).redirect('/dashboard/host');
  }

  await Promise.all([
    Review.deleteMany({ listing: listing._id }),
    Wishlist.deleteMany({ listing: listing._id }),
    BookedDate.deleteMany({ listing: listing._id }),
    BlockedDate.deleteMany({ listing: listing._id }),
    Booking.deleteMany({ listing: listing._id }),
    PropertyReport.deleteMany({ listing: listing._id }),
    cloudinaryService.deleteMultipleCloudinaryImages(listing.images),
  ]);

  await Listing.findByIdAndDelete(listing._id);

  req.flash('success', `"${listing.title}" and all associated records were deleted.`);
  return res.redirect('/dashboard/host');
});

exports.reportListing = catchAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) {
    return next(new AppError('Listing not found.', 404));
  }

  if (String(listing.host) === String(req.user._id)) {
    const msg = 'You cannot report your own listing.';
    if (wantsJson(req)) return res.status(400).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/listings/${listing._id}`);
  }

  const existingOpen = await PropertyReport.findOne({
    listing: listing._id,
    reporter: req.user._id,
    status: { $in: ['open', 'reviewing'] },
  });

  if (existingOpen) {
    const msg = 'You already have an open report under review for this property.';
    if (wantsJson(req)) return res.status(409).json({ status: 'fail', message: msg });
    req.flash('error', msg);
    return res.redirect(`/listings/${listing._id}`);
  }

  await PropertyReport.create({
    listing: listing._id,
    reporter: req.user._id,
    reason: req.body.reason,
    description: req.body.description,
  });

  if (wantsJson(req)) {
    return res.status(201).json({ status: 'success', message: 'Report submitted for trust & safety review.' });
  }
  req.flash('success', 'Thank you. Our trust & safety team has received your report.');
  return res.redirect(`/listings/${listing._id}`);
});
