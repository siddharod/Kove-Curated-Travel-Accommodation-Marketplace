const config = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const { SAMPLE_LISTINGS } = require('./sampleData');
const { enumerateNights, todayUTC, MS_PER_DAY } = require('../utils/dateUtils');
const { SERVICE_FEE_RATE } = require('../utils/constants');

async function seedDatabase({ silent = false } = {}) {
  await connectDB(config.mongodbUri);

  // Clear existing data in clean order
  await Promise.all([
    BookedDate.deleteMany({}),
    Review.deleteMany({}),
    Wishlist.deleteMany({}),
    Booking.deleteMany({}),
    Listing.deleteMany({}),
    User.deleteMany({}),
  ]);

  const [guestPasswordHash, hostPasswordHash] = await Promise.all([
    User.hashPassword('GuestDemo!2026'),
    User.hashPassword('HostDemo!2026'),
  ]);

  const [demoGuest, demoHost, secondHost] = await User.create([
    {
      fullName: 'Maya Lin',
      email: 'guest@kove.dev',
      passwordHash: guestPasswordHash,
      roles: ['guest'],
      location: 'San Francisco, USA',
      bio: 'Architectural photographer and slow-travel enthusiast.',
    },
    {
      fullName: 'Julian Mercer',
      email: 'host@kove.dev',
      passwordHash: hostPasswordHash,
      roles: ['guest', 'host'],
      location: 'Positano & Lisbon',
      bio: 'Boutique hospitality curator restoring coastal villas and timber retreats.',
      isVerifiedHost: true,
    },
    {
      fullName: 'Claire Moreau',
      email: 'claire@kove.dev',
      passwordHash: hostPasswordHash,
      roles: ['guest', 'host'],
      location: 'Paris & Zermatt',
      bio: 'Interior architect hosting thoughtful homes across Europe and Japan.',
      isVerifiedHost: true,
    },
  ]);

  const listingDocs = SAMPLE_LISTINGS.map((item, idx) => ({
    title: item.title,
    description: item.description,
    country: item.country,
    city: item.city,
    address: item.address,
    exactAddress: item.exactAddress,
    pricePerNight: item.pricePerNight,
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

  // Create past completed bookings so reviews & guest history are populated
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
      totalAmount: subtotal + serviceFee,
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

  // Create one past completed stay WITHOUT a review yet so demoGuest can test submitting a review immediately!
  const unreviewedPastListing = listings[5];
  await Booking.create({
    guest: demoGuest._id,
    listing: unreviewedPastListing._id,
    host: unreviewedPastListing.host,
    checkIn: daysFromNow(-5),
    checkOut: daysFromNow(-2),
    guestsCount: 2,
    nights: 3,
    pricePerNight: unreviewedPastListing.pricePerNight,
    serviceFee: Math.round(3 * unreviewedPastListing.pricePerNight * SERVICE_FEE_RATE),
    totalAmount:
      3 * unreviewedPastListing.pricePerNight +
      Math.round(3 * unreviewedPastListing.pricePerNight * SERVICE_FEE_RATE),
    status: 'completed',
  });

  // Create one upcoming confirmed booking with BookedDate locks
  const upcomingListing = listings[6];
  const upCheckIn = daysFromNow(14);
  const upCheckOut = daysFromNow(18);
  const upNights = 4;
  const upSubtotal = upNights * upcomingListing.pricePerNight;
  const upFee = Math.round(upSubtotal * SERVICE_FEE_RATE);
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
    totalAmount: upSubtotal + upFee,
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

  // Wishlist items for demo guest
  await Wishlist.insertMany([
    { user: demoGuest._id, listing: listings[0]._id },
    { user: demoGuest._id, listing: listings[4]._id },
    { user: demoGuest._id, listing: listings[7]._id },
  ]);

  if (!silent) {
    console.log(`Seeded ${listings.length} listings, 3 users, 7 bookings, 5 reviews, and 3 wishlist items.`);
    console.log('Dev Guest: guest@kove.dev / GuestDemo!2026');
    console.log('Dev Host:  host@kove.dev  / HostDemo!2026');
  }

  return { demoGuest, demoHost, secondHost, listings };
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

