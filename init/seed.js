const config = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const BlockedDate = require('../models/BlockedDate');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const PromoCode = require('../models/PromoCode');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Notification = require('../models/Notification');
const PropertyReport = require('../models/PropertyReport');
const SupportTicket = require('../models/SupportTicket');
const EmailLog = require('../models/EmailLog');
const RecentlyViewed = require('../models/RecentlyViewed');
const { SAMPLE_LISTINGS } = require('./sampleData');
const { enumerateNights, todayUTC, formatISODate, MS_PER_DAY } = require('../utils/dateUtils');
const { SERVICE_FEE_RATE } = require('../utils/constants');

async function seedDatabase({ silent = false } = {}) {
  await connectDB(config.mongodbUri);

  await Promise.all([
    BookedDate.deleteMany({}),
    BlockedDate.deleteMany({}),
    Review.deleteMany({}),
    Wishlist.deleteMany({}),
    Booking.deleteMany({}),
    Listing.deleteMany({}),
    PromoCode.deleteMany({}),
    Conversation.deleteMany({}),
    Message.deleteMany({}),
    Notification.deleteMany({}),
    PropertyReport.deleteMany({}),
    SupportTicket.deleteMany({}),
    EmailLog.deleteMany({}),
    RecentlyViewed.deleteMany({}),
    User.deleteMany({}),
  ]);

  const [guestPasswordHash, hostPasswordHash, adminPasswordHash] = await Promise.all([
    User.hashPassword('GuestDemo!2026'),
    User.hashPassword('HostDemo!2026'),
    User.hashPassword('AdminDemo!2026'),
  ]);

  const [demoGuest, demoHost, secondHost, demoAdmin] = await User.create([
    {
      fullName: 'Maya Lin',
      email: 'guest@kove.dev',
      passwordHash: guestPasswordHash,
      roles: ['guest'],
      emailVerified: true,
      location: 'San Francisco, USA',
      bio: 'Architectural photographer and slow-travel enthusiast.',
    },
    {
      fullName: 'Julian Mercer',
      email: 'host@kove.dev',
      passwordHash: hostPasswordHash,
      roles: ['guest', 'host'],
      emailVerified: true,
      location: 'Positano & Lisbon',
      bio: 'Boutique hospitality curator restoring coastal villas and timber retreats.',
      isVerifiedHost: true,
      hostVerification: { status: 'approved' },
    },
    {
      fullName: 'Claire Moreau',
      email: 'claire@kove.dev',
      passwordHash: hostPasswordHash,
      roles: ['guest', 'host'],
      emailVerified: true,
      location: 'Paris & Zermatt',
      bio: 'Interior architect hosting thoughtful homes across Europe and Japan.',
      isVerifiedHost: true,
      hostVerification: { status: 'approved' },
    },
    {
      fullName: 'Kove Trust Admin',
      email: 'admin@kove.dev',
      passwordHash: adminPasswordHash,
      roles: ['guest', 'host', 'admin'],
      emailVerified: true,
      isVerifiedHost: true,
      hostVerification: { status: 'approved' },
    },
  ]);

  const policies = ['flexible', 'moderate', 'strict'];

  const listingDocs = SAMPLE_LISTINGS.map((item, idx) => ({
    title: item.title,
    description: item.description,
    country: item.country,
    city: item.city,
    address: item.address,
    exactAddress: item.exactAddress,
    pricePerNight: item.pricePerNight,
    weekendSurchargePercent: idx % 2 === 0 ? 12 : 0,
    taxRatePercent: 8,
    minNights: 1,
    maxNights: 60,
    cancellationPolicy: policies[idx % policies.length],
    category: item.category,
    propertyType: item.propertyType,
    maxGuests: item.maxGuests,
    bedrooms: item.bedrooms,
    bathrooms: item.bathrooms,
    amenities: item.amenities,
    images: item.images,
    geometry: {
      type: 'Point',
      coordinates: item.coordinates,
    },
    host: idx % 3 === 0 ? secondHost._id : demoHost._id,
    isFeatured: item.isFeatured,
    isActive: true,
  }));

  const listings = await Listing.insertMany(listingDocs);

  const today = todayUTC();
  const daysFromNow = (offset) => new Date(today.getTime() + offset * MS_PER_DAY);

  const completedFixtures = [
    {
      listing: listings[0],
      checkIn: daysFromNow(-40),
      checkOut: daysFromNow(-36),
      rating: 5,
      comment:
        'Waking up above the Positano cliffs was unforgettable. Spotless limestone interiors, responsive host, and the pool terrace is even better in person.',
    },
    {
      listing: listings[1],
      checkIn: daysFromNow(-28),
      checkOut: daysFromNow(-25),
      rating: 5,
      comment:
        'Quiet cedar cabin surrounded by tall pines. Fast Wi-Fi for remote mornings and an incredible soaking tub under the stars.',
    },
    {
      listing: listings[2],
      checkIn: daysFromNow(-20),
      checkOut: daysFromNow(-16),
      rating: 4,
      comment:
        'Authentic Kyoto craftsmanship steps from peaceful temple lanes. The hinoki bath after long walks was pure bliss.',
    },
    {
      listing: listings[3],
      checkIn: daysFromNow(-14),
      checkOut: daysFromNow(-10),
      rating: 5,
      comment:
        'Direct views of the Matterhorn from the terrace and a spotless Finnish sauna after skiing. Easily our favorite alpine stay.',
    },
    {
      listing: listings[4],
      checkIn: daysFromNow(-9),
      checkOut: daysFromNow(-6),
      rating: 5,
      comment:
        'Unmatched sunset views over the caldera. Peaceful, minimal, and thoughtfully stocked with local olive oil and wine.',
    },
  ];

  for (const fx of completedFixtures) {
    const nights = 4;
    const subtotal = nights * fx.listing.pricePerNight;
    const serviceFee = Math.round(subtotal * SERVICE_FEE_RATE);
    const taxes = Math.round(subtotal * 0.08);
    const booking = await Booking.create({
      guest: demoGuest._id,
      listing: fx.listing._id,
      host: fx.listing.host,
      checkIn: fx.checkIn,
      checkOut: fx.checkOut,
      guestsCount: Math.min(2, fx.listing.maxGuests),
      nights,
      pricePerNight: fx.listing.pricePerNight,
      serviceFee,
      totalAmount: subtotal + serviceFee + taxes,
      priceBreakdown: {
        baseTotal: subtotal,
        weekendCharges: 0,
        seasonalAdjustment: 0,
        serviceFee,
        taxes,
        promoDiscount: 0,
        currency: 'USD',
      },
      cancellationPolicySnapshot: fx.listing.cancellationPolicy,
      status: 'completed',
    });

    await Review.create({
      listing: fx.listing._id,
      author: demoGuest._id,
      booking: booking._id,
      rating: fx.rating,
      comment: fx.comment,
    });
    await Review.recalculateListingRating(fx.listing._id);
  }

  const unreviewedPastListing = listings[5];
  const unrevSub = 3 * unreviewedPastListing.pricePerNight;
  const unrevFee = Math.round(unrevSub * SERVICE_FEE_RATE);
  await Booking.create({
    guest: demoGuest._id,
    listing: unreviewedPastListing._id,
    host: unreviewedPastListing.host,
    checkIn: daysFromNow(-5),
    checkOut: daysFromNow(-2),
    guestsCount: 2,
    nights: 3,
    pricePerNight: unreviewedPastListing.pricePerNight,
    serviceFee: unrevFee,
    totalAmount: unrevSub + unrevFee,
    status: 'completed',
  });

  const upcomingListing = listings[6];
  const upCheckIn = daysFromNow(14);
  const upCheckOut = daysFromNow(18);
  const upNights = 4;
  const upSubtotal = upNights * upcomingListing.pricePerNight;
  const upFee = Math.round(upSubtotal * SERVICE_FEE_RATE);
  const upTax = Math.round(upSubtotal * 0.08);
  const upcomingBooking = await Booking.create({
    guest: demoGuest._id,
    listing: upcomingListing._id,
    host: upcomingListing.host,
    checkIn: upCheckIn,
    checkOut: upCheckOut,
    guestsCount: 2,
    nights: upNights,
    pricePerNight: upcomingListing.pricePerNight,
    serviceFee: upFee,
    totalAmount: upSubtotal + upFee + upTax,
    priceBreakdown: {
      baseTotal: upSubtotal,
      serviceFee: upFee,
      taxes: upTax,
      currency: 'USD',
    },
    cancellationPolicySnapshot: upcomingListing.cancellationPolicy,
    status: 'confirmed',
  });

  const lockNights = enumerateNights(upCheckIn, upCheckOut);
  await BookedDate.insertMany(
    lockNights.map((dateKey) => ({
      listing: upcomingListing._id,
      dateKey,
      booking: upcomingBooking._id,
    }))
  );

  // Sample maintenance block on listing[1]
  await BlockedDate.create({
    listing: listings[1]._id,
    dateKey: formatISODate(daysFromNow(25)),
    reason: 'maintenance',
    note: 'Annual timber deck oiling',
    createdBy: listings[1].host,
  });

  // Sample active promo code
  await PromoCode.create({
    code: 'WELCOME10',
    description: '10% off your stay (up to $100 off)',
    discountType: 'percentage',
    discountValue: 10,
    minBookingAmount: 100,
    maxDiscount: 100,
    expiresAt: daysFromNow(180),
    usageLimit: 500,
    perUserLimit: 1,
    isActive: true,
    createdBy: demoAdmin._id,
  });

  // Sample conversation & welcome notification
  const conv = await Conversation.create({
    participants: [demoGuest._id, demoHost._id],
    listing: listings[1]._id,
    lastMessagePreview: 'Looking forward to hosting you! Early check-in is available.',
    lastMessageAt: new Date(),
    unreadCounts: new Map([
      [String(demoGuest._id), 1],
      [String(demoHost._id), 0],
    ]),
  });

  await Message.create([
    {
      conversation: conv._id,
      sender: demoGuest._id,
      body: 'Hi Julian, is early bag drop possible around noon?',
      readBy: [demoGuest._id, demoHost._id],
    },
    {
      conversation: conv._id,
      sender: demoHost._id,
      body: 'Looking forward to hosting you! Early check-in is available.',
      readBy: [demoHost._id],
    },
  ]);

  await Notification.create({
    recipient: demoGuest._id,
    type: 'new_message',
    title: 'New message from Julian Mercer',
    message: 'Looking forward to hosting you! Early check-in is available.',
    link: `/messages/${conv._id}`,
  });

  await Wishlist.insertMany([
    { user: demoGuest._id, listing: listings[0]._id },
    { user: demoGuest._id, listing: listings[4]._id },
    { user: demoGuest._id, listing: listings[7]._id },
  ]);

  if (!silent) {
    console.log(`Seeded ${listings.length} listings, 4 users (including admin), promos, and sample messages.`);
    console.log('Dev Guest: guest@kove.dev / GuestDemo!2026');
    console.log('Dev Host:  host@kove.dev  / HostDemo!2026');
    console.log('Dev Admin: admin@kove.dev / AdminDemo!2026');
  }

  return { demoGuest, demoHost, secondHost, demoAdmin, listings };
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      await disconnectDB();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await disconnectDB();
      process.exit(1);
    });
}

module.exports = { seedDatabase };
