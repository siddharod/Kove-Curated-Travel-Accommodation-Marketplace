process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const net = require('node:net');
const request = require('supertest');
const mongoose = require('mongoose');
const session = require('express-session');

const cloudinaryService = require('../utils/cloudinaryService');
// Stub Cloudinary calls during automated integration tests
cloudinaryService.uploadMultipleImages = async (files) =>
  (files || []).map((_f, i) => ({
    url: `https://res.cloudinary.com/demo/image/upload/v1/test-img-${Date.now()}-${i}.jpg`,
    publicId: `test/mock-${Date.now()}-${i}`,
  }));
cloudinaryService.deleteMultipleCloudinaryImages = async () => {};
cloudinaryService.deleteCloudinaryImage = async () => null;

const { connectDB, disconnectDB } = require('../config/db');
const { createApp } = require('../app');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const Review = require('../models/Review');
const Wishlist = require('../models/Wishlist');
const { todayUTC, MS_PER_DAY, formatISODate } = require('../utils/dateUtils');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
}

function findLocalMongodBinary() {
  const baseDir = 'C:\\Program Files\\MongoDB\\Server';
  if (!fs.existsSync(baseDir)) return null;
  const versions = fs.readdirSync(baseDir);
  for (const v of versions) {
    const candidate = path.join(baseDir, v, 'bin', 'mongod.exe');
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

async function startTestMongo() {
  if (process.env.TEST_MONGODB_URI) {
    return { uri: process.env.TEST_MONGODB_URI, stop: async () => {} };
  }

  const localBin = findLocalMongodBinary();
  if (localBin) {
    const port = await getFreePort();
    const dbPath = fs.mkdtempSync(path.join(os.tmpdir(), 'kove-test-mongo-'));
    const proc = spawn(localBin, ['--dbpath', dbPath, '--port', String(port), '--bind_ip', '127.0.0.1'], {
      stdio: 'ignore',
    });

    const uri = `mongodb://127.0.0.1:${port}/kove_test`;
    // Wait for mongod port to accept connections
    for (let i = 0; i < 40; i++) {
      const ready = await new Promise((resolve) => {
        const sock = net.connect(port, '127.0.0.1', () => {
          sock.destroy();
          resolve(true);
        });
        sock.on('error', () => resolve(false));
      });
      if (ready) break;
      await new Promise((r) => setTimeout(r, 250));
    }

    return {
      uri,
      stop: async () => {
        proc.kill();
        await new Promise((r) => setTimeout(r, 400));
        fs.rmSync(dbPath, { recursive: true, force: true });
      },
    };
  }

  const { MongoMemoryServer } = require('mongodb-memory-server');
  const mongod = await MongoMemoryServer.create();
  return {
    uri: mongod.getUri(),
    stop: async () => mongod.stop(),
  };
}

function extractCsrf(html) {
  const match = /name="_csrf" value="([^"]+)"/.exec(html) || /name="csrf-token" content="([^"]+)"/.exec(html);
  return match ? match[1] : '';
}

async function registerAndLogin(app, { fullName, email, password, accountType = 'guest' }) {
  const agent = request.agent(app);
  const regPage = await agent.get('/register');
  const csrf = extractCsrf(regPage.text);

  const res = await agent.post('/register').type('form').send({
    _csrf: csrf,
    fullName,
    email,
    password,
    confirmPassword: password,
    accountType,
  });

  return { agent, csrf, registerRes: res };
}

describe('Kove Marketplace Full-Stack Integration Suite', () => {
  let mongoHandle;
  let app;

  before(async () => {
    mongoHandle = await startTestMongo();
    await connectDB(mongoHandle.uri);
    app = createApp({
      mongodbUri: mongoHandle.uri,
      sessionStore: new session.MemoryStore(),
    });
  });

  after(async () => {
    await disconnectDB();
    if (mongoHandle) {
      await mongoHandle.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      BookedDate.deleteMany({}),
      Review.deleteMany({}),
      Wishlist.deleteMany({}),
      Booking.deleteMany({}),
      Listing.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  describe('Authentication & Security', () => {
    it('registers user, hashes password, enforces CSRF, logs out and logs back in', async () => {
      const agent = request.agent(app);
      const regPage = await agent.get('/register');
      assert.equal(regPage.status, 200);
      const csrf = extractCsrf(regPage.text);
      assert.ok(csrf.length > 20);

      // Missing CSRF must be rejected with 403
      const csrfFail = await agent.post('/register').type('form').send({
        fullName: 'No CSRF',
        email: 'nocsrf@kove.dev',
        password: 'Password123!',
        confirmPassword: 'Password123!',
      });
      assert.equal(csrfFail.status, 403);

      // Valid registration
      const regRes = await agent.post('/register').type('form').send({
        _csrf: csrf,
        fullName: 'Alice Traveler',
        email: 'alice@kove.dev',
        password: 'Password123!',
        confirmPassword: 'Password123!',
        accountType: 'guest',
      });
      assert.equal(regRes.status, 302);
      assert.equal(regRes.headers.location, '/');

      const dbUser = await User.findOne({ email: 'alice@kove.dev' }).select('+passwordHash');
      assert.ok(dbUser);
      assert.notEqual(dbUser.passwordHash, 'Password123!');
      assert.ok(dbUser.passwordHash.startsWith('$2'));

      // Duplicate email registration rejected
      const agent2 = request.agent(app);
      const regPage2 = await agent2.get('/register');
      const dupRes = await agent2
        .post('/register')
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: extractCsrf(regPage2.text),
          fullName: 'Alice Clone',
          email: 'alice@kove.dev',
          password: 'Password123!',
          confirmPassword: 'Password123!',
        });
      assert.equal(dupRes.status, 409);

      // Session persistence on protected route
      const dashRes = await agent.get('/dashboard/guest');
      assert.equal(dashRes.status, 200);
      assert.match(dashRes.text, /Alice/);

      // Logout clears session
      const profileRes = await agent.get('/profile');
      const logoutCsrf = extractCsrf(profileRes.text);
      const logoutRes = await agent.post('/logout').type('form').send({ _csrf: logoutCsrf });
      assert.equal(logoutRes.status, 302);

      const afterLogout = await agent.get('/dashboard/guest');
      assert.equal(afterLogout.status, 302);
      assert.equal(afterLogout.headers.location, '/login');

      // Login with wrong password fails
      const loginPage = await agent.get('/login');
      const loginCsrf = extractCsrf(loginPage.text);
      const badLogin = await agent
        .post('/login')
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: loginCsrf,
          email: 'alice@kove.dev',
          password: 'WrongPassword!',
        });
      assert.equal(badLogin.status, 401);

      // Valid login succeeds
      const goodLogin = await agent.post('/login').type('form').send({
        _csrf: loginCsrf,
        email: 'alice@kove.dev',
        password: 'Password123!',
      });
      assert.equal(goodLogin.status, 302);
    });
  });

  describe('Listings CRUD & Ownership', () => {
    it('allows host to create, view, update, and delete listings while blocking non-owners', async () => {
      const { agent: hostAgent } = await registerAndLogin(app, {
        fullName: 'Host One',
        email: 'host1@kove.dev',
        password: 'Password123!',
        accountType: 'host',
      });
      const { agent: guestAgent } = await registerAndLogin(app, {
        fullName: 'Guest One',
        email: 'guest1@kove.dev',
        password: 'Password123!',
        accountType: 'guest',
      });

      const newPage = await hostAgent.get('/listings/new');
      assert.equal(newPage.status, 200);
      const csrf = extractCsrf(newPage.text);

      // Guest cannot access /listings/new
      const guestNew = await guestAgent.get('/listings/new');
      assert.equal(guestNew.status, 302);
      assert.equal(guestNew.headers.location, '/become-host');

      // Create listing with image buffer
      const createRes = await hostAgent
        .post(`/listings?_csrf=${csrf}`)
        .field('title', 'Amalfi Sunlit Coastal Residence')
        .field('description', 'A serene limestone residence perched over the Amalfi cliffs with private terrace.')
        .field('country', 'Italy')
        .field('city', 'Positano')
        .field('address', 'Fornillo District')
        .field('exactAddress', 'Via Private Secret 99')
        .field('pricePerNight', '350')
        .field('category', 'Beachfront')
        .field('propertyType', 'Entire villa')
        .field('maxGuests', '4')
        .field('bedrooms', '2')
        .field('bathrooms', '2')
        .field('amenities', 'Wi-Fi')
        .field('amenities', 'Pool')
        .field('lat', '40.6281')
        .field('lng', '14.4850')
        .attach('images', Buffer.from('fake-jpeg-data'), { filename: 'villa.jpg', contentType: 'image/jpeg' });

      assert.equal(createRes.status, 302);
      const listing = await Listing.findOne({ title: 'Amalfi Sunlit Coastal Residence' });
      assert.ok(listing);

      // Public listing detail page hides exactAddress
      const showRes = await guestAgent.get(`/listings/${listing._id}`);
      assert.equal(showRes.status, 200);
      assert.match(showRes.text, /Amalfi Sunlit Coastal Residence/);
      assert.doesNotMatch(showRes.text, /Via Private Secret 99/);

      // Non-owner cannot edit or delete
      const guestEdit = await guestAgent.get(`/listings/${listing._id}/edit`);
      assert.equal(guestEdit.status, 302);

      // Another host cannot edit or delete
      const { agent: host2Agent } = await registerAndLogin(app, {
        fullName: 'Host Two',
        email: 'host2@kove.dev',
        password: 'Password123!',
        accountType: 'host',
      });
      const host2Edit = await host2Agent.get(`/listings/${listing._id}/edit`);
      assert.equal(host2Edit.status, 403);

      // Owner updates listing
      const editPage = await hostAgent.get(`/listings/${listing._id}/edit`);
      assert.equal(editPage.status, 200);
      const editCsrf = extractCsrf(editPage.text);

      const updateRes = await hostAgent
        .put(`/listings/${listing._id}?_csrf=${editCsrf}`)
        .field('title', 'Amalfi Updated Cliffside Villa')
        .field('description', 'Updated architectural description with new oceanfront terrace and plunge pool.')
        .field('country', 'Italy')
        .field('city', 'Positano')
        .field('address', 'Fornillo District')
        .field('pricePerNight', '420')
        .field('category', 'Beachfront')
        .field('propertyType', 'Entire villa')
        .field('maxGuests', '5')
        .field('bedrooms', '2')
        .field('bathrooms', '2')
        .field('lat', '40.6281')
        .field('lng', '14.4850');
      assert.equal(updateRes.status, 302);

      const updated = await Listing.findById(listing._id);
      assert.equal(updated.pricePerNight, 420);
      assert.equal(updated.title, 'Amalfi Updated Cliffside Villa');

      // Owner deletes listing (no active bookings)
      const delRes = await hostAgent
        .delete(`/listings/${listing._id}`)
        .type('form')
        .send({ _csrf: editCsrf });
      assert.equal(delRes.status, 302);
      const afterDel = await Listing.findById(listing._id);
      assert.equal(afterDel, null);
    });
  });

  describe('Bookings, Overlap Prevention & Concurrency', () => {
    it('validates dates/capacity, calculates server price, prevents concurrent double-bookings, and cancels cleanly', async () => {
      const host = await User.create({
        fullName: 'Villa Host',
        email: 'vh@kove.dev',
        passwordHash: await User.hashPassword('Password123!'),
        roles: ['guest', 'host'],
      });

      const listing = await Listing.create({
        title: 'Kyoto Garden Pavilion',
        description: 'Quiet Kyoto sanctuary with private moss garden and soaking tub.',
        country: 'Japan',
        city: 'Kyoto',
        address: 'Higashiyama',
        exactAddress: '42 Secret Lane, Kyoto',
        pricePerNight: 200,
        category: 'Trending destinations',
        propertyType: 'Architectural home',
        maxGuests: 3,
        bedrooms: 1,
        bathrooms: 1,
        amenities: ['Wi-Fi', 'Kitchen'],
        images: [{ url: 'https://images.unsplash.com/photo-1493976040374-85c8e12f0c0e?w=800', publicId: 'seed/k1' }],
        geometry: { type: 'Point', coordinates: [135.77, 35.0] },
        host: host._id,
      });

      const { agent: g1 } = await registerAndLogin(app, {
        fullName: 'Guest A',
        email: 'ga@kove.dev',
        password: 'Password123!',
      });
      const { agent: g2 } = await registerAndLogin(app, {
        fullName: 'Guest B',
        email: 'gb@kove.dev',
        password: 'Password123!',
      });

      const today = todayUTC();
      const checkIn = formatISODate(new Date(today.getTime() + 10 * MS_PER_DAY));
      const checkOut = formatISODate(new Date(today.getTime() + 13 * MS_PER_DAY)); // 3 nights
      const pastDate = formatISODate(new Date(today.getTime() - 3 * MS_PER_DAY));

      const detail1 = await g1.get(`/listings/${listing._id}`);
      const csrf1 = extractCsrf(detail1.text);
      const detail2 = await g2.get(`/listings/${listing._id}`);
      const csrf2 = extractCsrf(detail2.text);

      // Invalid past date rejected
      const pastRes = await g1
        .post(`/listings/${listing._id}/bookings`)
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: csrf1,
          checkIn: pastDate,
          checkOut,
          guestsCount: 2,
        });
      assert.equal(pastRes.status, 400);

      // Exceeding maxGuests rejected
      const capRes = await g1
        .post(`/listings/${listing._id}/bookings`)
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: csrf1,
          checkIn,
          checkOut,
          guestsCount: 6,
        });
      assert.equal(capRes.status, 400);

      // Concurrent race test: two guests try to book the exact same dates simultaneously
      const [raceA, raceB] = await Promise.all([
        g1
          .post(`/listings/${listing._id}/bookings`)
          .set('Accept', 'application/json')
          .type('form')
          .send({
            _csrf: csrf1,
            checkIn,
            checkOut,
            guestsCount: 2,
          }),
        g2
          .post(`/listings/${listing._id}/bookings`)
          .set('Accept', 'application/json')
          .type('form')
          .send({
            _csrf: csrf2,
            checkIn,
            checkOut,
            guestsCount: 2,
          }),
      ]);

      const statuses = [raceA.status, raceB.status].sort();
      assert.deepEqual(statuses, [201, 409]);

      // Search availability exclusion: booked listing must NOT appear in results when searching overlapping dates
      const availSearch = await g2.get(`/listings?checkIn=${checkIn}&checkOut=${checkOut}`);
      assert.equal(availSearch.status, 200);
      assert.match(availSearch.text, /Showing <strong>0<\/strong> of <strong>0<\/strong>/);
      assert.match(availSearch.text, /No stays match your current filters/);

      const bookingsInDb = await Booking.find({ listing: listing._id, status: 'confirmed' });
      assert.equal(bookingsInDb.length, 1);
      // 3 nights * $200 = $600 + 12% ($72) = $672
      assert.equal(bookingsInDb[0].nights, 3);
      assert.equal(bookingsInDb[0].totalAmount, 672);

      // Listing cannot be deleted while confirmed upcoming booking exists
      const winnerBooking = bookingsInDb[0];
      const winnerAgent = raceA.status === 201 ? g1 : g2;
      const loserAgent = raceA.status === 201 ? g2 : g1;

      // Unauthorized guest cannot view or cancel winner's booking
      const unauthView = await loserAgent.get(`/bookings/${winnerBooking._id}`);
      assert.equal(unauthView.status, 403);

      // Winner can view receipt including exactAddress
      const receiptRes = await winnerAgent.get(`/bookings/${winnerBooking._id}`);
      assert.equal(receiptRes.status, 200);
      assert.match(receiptRes.text, /42 Secret Lane, Kyoto/);

      // Cancel booking releases BookedDate locks immediately
      const cancelCsrf = extractCsrf(receiptRes.text);
      const cancelRes = await winnerAgent
        .post(`/bookings/${winnerBooking._id}/cancel`)
        .type('form')
        .send({ _csrf: cancelCsrf });
      assert.equal(cancelRes.status, 302);

      const remainingLocks = await BookedDate.countDocuments({ listing: listing._id });
      assert.equal(remainingLocks, 0);

      // Now Guest B can successfully book those freed dates
      const availRes = await g2.get(`/listings/${listing._id}/availability?checkIn=${checkIn}&checkOut=${checkOut}&guests=2`);
      assert.equal(availRes.status, 200);
      assert.equal(availRes.body.available, true);
    });
  });

  describe('Search, Reviews & Wishlist', () => {
    it('filters listings accurately, enforces completed-stay reviews with rating aggregation, and persists wishlist', async () => {
      const host = await User.create({
        fullName: 'Search Host',
        email: 'sh@kove.dev',
        passwordHash: await User.hashPassword('Password123!'),
        roles: ['guest', 'host'],
      });

      const [beach, mountain] = await Listing.create([
        {
          title: 'Malibu Ocean Deck',
          description: 'Beachfront architectural home with expansive ocean deck and pool.',
          country: 'USA',
          city: 'Malibu',
          address: 'Carbon Beach',
          pricePerNight: 500,
          category: 'Beachfront',
          propertyType: 'Entire villa',
          maxGuests: 6,
          bedrooms: 3,
          bathrooms: 3,
          amenities: ['Wi-Fi', 'Pool', 'Ocean view'],
          images: [{ url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800', publicId: 'seed/m1' }],
          geometry: { type: 'Point', coordinates: [-118.68, 34.03] },
          host: host._id,
        },
        {
          title: 'Banff Timber Cabin',
          description: 'Cozy timber mountain cabin surrounded by pine trees and trails.',
          country: 'Canada',
          city: 'Banff',
          address: 'Tunnel Mountain',
          pricePerNight: 180,
          category: 'Cabins',
          propertyType: 'Private cabin',
          maxGuests: 2,
          bedrooms: 1,
          bathrooms: 1,
          amenities: ['Wi-Fi', 'Fireplace'],
          images: [{ url: 'https://images.unsplash.com/photo-1542718610-a1d656d1884c?w=800', publicId: 'seed/b1' }],
          geometry: { type: 'Point', coordinates: [-115.55, 51.17] },
          host: host._id,
        },
      ]);

      const { agent: guestAgent } = await registerAndLogin(app, {
        fullName: 'Reviewer Guest',
        email: 'rev@kove.dev',
        password: 'Password123!',
      });
      const guestUser = await User.findOne({ email: 'rev@kove.dev' });

      // Search filters
      const searchRes = await guestAgent.get('/listings?category=Cabins&maxPrice=250&amenities=Fireplace');
      assert.equal(searchRes.status, 200);
      assert.match(searchRes.text, /Banff Timber Cabin/);
      assert.doesNotMatch(searchRes.text, /Malibu Ocean Deck/);

      // Wishlist toggle via JSON
      const homeRes = await guestAgent.get('/listings');
      const csrf = extractCsrf(homeRes.text);
      const wishAdd = await guestAgent
        .post(`/wishlist/toggle/${beach._id}`)
        .set('Accept', 'application/json')
        .send({ _csrf: csrf });
      assert.equal(wishAdd.status, 200);
      assert.equal(wishAdd.body.saved, true);

      const wishPage = await guestAgent.get('/wishlist');
      assert.equal(wishPage.status, 200);
      assert.match(wishPage.text, /Malibu Ocean Deck/);

      // Review without completed stay must be blocked (403)
      const unauthRev = await guestAgent
        .post(`/listings/${beach._id}/reviews`)
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: csrf,
          rating: 5,
          comment: 'Trying to review without ever staying here!',
        });
      assert.equal(unauthRev.status, 403);

      // Seed a completed stay and submit review
      const today = todayUTC();
      const pastBooking = await Booking.create({
        guest: guestUser._id,
        listing: beach._id,
        host: host._id,
        checkIn: new Date(today.getTime() - 10 * MS_PER_DAY),
        checkOut: new Date(today.getTime() - 7 * MS_PER_DAY),
        guestsCount: 2,
        nights: 3,
        pricePerNight: 500,
        serviceFee: 180,
        totalAmount: 1680,
        status: 'completed',
      });

      const revRes = await guestAgent.post(`/listings/${beach._id}/reviews`).type('form').send({
        _csrf: csrf,
        bookingId: pastBooking._id.toString(),
        rating: 5,
        comment: 'Incredible oceanfront stay with spotless interiors and thoughtful details.',
      });
      assert.equal(revRes.status, 302);

      const refreshedBeach = await Listing.findById(beach._id);
      assert.equal(refreshedBeach.averageRating, 5);
      assert.equal(refreshedBeach.reviewCount, 1);

      // Duplicate review for same booking prevented (409)
      const dupRev = await guestAgent
        .post(`/listings/${beach._id}/reviews`)
        .set('Accept', 'application/json')
        .type('form')
        .send({
          _csrf: csrf,
          bookingId: pastBooking._id.toString(),
          rating: 4,
          comment: 'Attempting a duplicate review on the same booking.',
        });
      assert.equal(dupRev.status, 409);

      // Guest & Host dashboard access checks
      const guestDash = await guestAgent.get('/dashboard/guest');
      assert.equal(guestDash.status, 200);
      assert.match(guestDash.text, /Malibu Ocean Deck/);

      const guestHostBlock = await guestAgent.get('/dashboard/host');
      assert.equal(guestHostBlock.status, 302);
      assert.equal(guestHostBlock.headers.location, '/become-host');

      // Update review updates averageRating
      const createdReview = await Review.findOne({ booking: pastBooking._id });
      const updRev = await guestAgent
        .put(`/listings/${beach._id}/reviews/${createdReview._id}`)
        .type('form')
        .send({
          _csrf: csrf,
          rating: 4,
          comment: 'Updated my review to reflect minor construction noise nearby.',
        });
      assert.equal(updRev.status, 302);
      const afterUpd = await Listing.findById(beach._id);
      assert.equal(afterUpd.averageRating, 4);

      // Delete review resets rating to 0
      const delRev = await guestAgent
        .delete(`/listings/${beach._id}/reviews/${createdReview._id}`)
        .type('form')
        .send({ _csrf: csrf });
      assert.equal(delRev.status, 302);
      const afterDel = await Listing.findById(beach._id);
      assert.equal(afterDel.averageRating, 0);
      assert.equal(afterDel.reviewCount, 0);
    });
  });
});

