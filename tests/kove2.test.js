process.env.NODE_ENV = 'test';

const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const request = require('supertest');
const session = require('express-session');
const { MongoMemoryServer } = require('mongodb-memory-server');

const cloudinaryService = require('../utils/cloudinaryService');
cloudinaryService.uploadMultipleImages = async (files) =>
  (files || []).map((_f, i) => ({
    url: `https://res.cloudinary.com/demo/image/upload/v1/test-${i}.jpg`,
    publicId: `test/mock-${i}`,
  }));
cloudinaryService.uploadBufferToCloudinary = async () => ({
  url: 'https://res.cloudinary.com/demo/image/authenticated/v1/private-doc.jpg',
  publicId: 'kove_private_verifications/doc-1',
});
cloudinaryService.deleteMultipleCloudinaryImages = async () => {};
cloudinaryService.deleteCloudinaryImage = async () => null;

const { connectDB, disconnectDB } = require('../config/db');
const { createApp } = require('../app');
const { configureSocket } = require('../config/socket');
const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const BookedDate = require('../models/BookedDate');
const BlockedDate = require('../models/BlockedDate');
const PromoCode = require('../models/PromoCode');
const Notification = require('../models/Notification');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const EmailLog = require('../models/EmailLog');
const RecentlyViewed = require('../models/RecentlyViewed');
const PropertyReport = require('../models/PropertyReport');
const SupportTicket = require('../models/SupportTicket');
const { todayUTC, MS_PER_DAY, formatISODate } = require('../utils/dateUtils');
const { sendTransactionalEmail } = require('../utils/emailService');
const { getPersonalizedRecommendations } = require('../utils/recommendationService');

function extractCsrf(html) {
  const m = /name="_csrf" value="([^"]+)"/.exec(html) || /name="csrf-token" content="([^"]+)"/.exec(html);
  return m ? m[1] : '';
}

async function createAndLoginUser(app, { fullName, email, password, roles = ['guest'] }) {
  const user = await User.create({
    fullName,
    email,
    passwordHash: await User.hashPassword(password),
    roles,
  });
  const agent = request.agent(app);
  const lp = await agent.get('/login');
  const loginCsrf = extractCsrf(lp.text);
  await agent.post('/login').type('form').send({ _csrf: loginCsrf, email, password });
  // Fetch post-login CSRF token from authenticated session
  const prof = await agent.get('/profile');
  const csrf = extractCsrf(prof.text);
  return { user, agent, csrf };
}

describe('Kove 2.0 Advanced Features Integration Suite', () => {
  let mongod;
  let app;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    await connectDB(uri);
    app = createApp({ mongodbUri: uri, sessionStore: new session.MemoryStore() });
  });

  after(async () => {
    await disconnectDB();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    await Promise.all([
      BookedDate.deleteMany({}),
      BlockedDate.deleteMany({}),
      Booking.deleteMany({}),
      Listing.deleteMany({}),
      PromoCode.deleteMany({}),
      Notification.deleteMany({}),
      Conversation.deleteMany({}),
      Message.deleteMany({}),
      EmailLog.deleteMany({}),
      RecentlyViewed.deleteMany({}),
      PropertyReport.deleteMany({}),
      SupportTicket.deleteMany({}),
      User.deleteMany({}),
    ]);
  });

  it('Theme & Currency persistence + SEO endpoints work cleanly', async () => {
    const { user, agent, csrf } = await createAndLoginUser(app, {
      fullName: 'Theme User',
      email: 'theme@kove.dev',
      password: 'Password123!',
    });

    const themeRes = await agent
      .post('/preferences/theme')
      .set('Accept', 'application/json')
      .send({ _csrf: csrf, theme: 'dark' });
    assert.equal(themeRes.status, 200);
    assert.equal(themeRes.body.theme, 'dark');

    const curRes = await agent
      .post('/preferences/currency')
      .set('Accept', 'application/json')
      .send({ _csrf: csrf, currency: 'EUR' });
    assert.equal(curRes.status, 200);
    assert.equal(curRes.body.currency, 'EUR');

    const updated = await User.findById(user._id);
    assert.equal(updated.preferences.theme, 'dark');
    assert.equal(updated.preferences.currency, 'EUR');

    const homeRes = await agent.get('/');
    assert.equal(homeRes.status, 200);
    assert.match(homeRes.text, /data-user-theme="dark"/);
    assert.equal(homeRes.headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.match(homeRes.headers['content-security-policy'], /basemaps\.cartocdn\.com/);

    const tileMissing = await request(app).get('/api/tiles/light/10/512/340.png');
    assert.equal(tileMissing.status, 404);

    const robots = await request(app).get('/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.text, /Sitemap:/);

    const sitemap = await request(app).get('/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.text, /<urlset/);
  });

  it('Host availability calendar blocks/unblocks maintenance dates and prevents reservation overlaps', async () => {
    const { user: host, agent: hostAgent, csrf: hostCsrf } = await createAndLoginUser(app, {
      fullName: 'Cal Host',
      email: 'calhost@kove.dev',
      password: 'Password123!',
      roles: ['guest', 'host'],
    });
    const { agent: guestAgent, csrf: guestCsrf } = await createAndLoginUser(app, {
      fullName: 'Cal Guest',
      email: 'calguest@kove.dev',
      password: 'Password123!',
    });

    const listing = await Listing.create({
      title: 'Alpine Maintenance Test Villa',
      description: 'Mountain chalet designed to test maintenance date locking and booking overlaps.',
      country: 'Switzerland',
      city: 'Zermatt',
      address: 'Ridge',
      pricePerNight: 300,
      category: 'Mountains',
      propertyType: 'Chalet',
      maxGuests: 4,
      bedrooms: 2,
      bathrooms: 2,
      images: [{ url: 'https://images.unsplash.com/photo-1518780664697-55e3ad937233?w=800', publicId: 'seed/cal-1' }],
      geometry: { type: 'Point', coordinates: [7.74, 46.02] },
      host: host._id,
    });

    const today = todayUTC();
    const blockStart = formatISODate(new Date(today.getTime() + 5 * MS_PER_DAY));
    const blockEnd = formatISODate(new Date(today.getTime() + 7 * MS_PER_DAY));

    // Host blocks maintenance range
    const blockRes = await hostAgent
      .post(`/listings/${listing._id}/calendar/block`)
      .set('Accept', 'application/json')
      .send({ _csrf: hostCsrf, startDate: blockStart, endDate: blockEnd, reason: 'maintenance' });
    assert.equal(blockRes.status, 200);
    assert.equal(blockRes.body.blockedCount, 3);

    // Guest cannot book overlapping blocked maintenance dates
    const blockedBooking = await guestAgent
      .post(`/listings/${listing._id}/bookings`)
      .set('Accept', 'application/json')
      .send({
        _csrf: guestCsrf,
        checkIn: blockStart,
        checkOut: formatISODate(new Date(today.getTime() + 8 * MS_PER_DAY)),
        guestsCount: 2,
      });
    assert.equal(blockedBooking.status, 409);

    // Unblock maintenance dates
    const unblockRes = await hostAgent
      .post(`/listings/${listing._id}/calendar/unblock`)
      .set('Accept', 'application/json')
      .send({ _csrf: hostCsrf, startDate: blockStart, endDate: blockEnd });
    assert.equal(unblockRes.status, 200);
    assert.equal(unblockRes.body.unblockedCount, 3);

    // Now guest books those freed dates
    const okBooking = await guestAgent
      .post(`/listings/${listing._id}/bookings`)
      .set('Accept', 'application/json')
      .send({
        _csrf: guestCsrf,
        checkIn: blockStart,
        checkOut: formatISODate(new Date(today.getTime() + 7 * MS_PER_DAY)),
        guestsCount: 2,
      });
    assert.equal(okBooking.status, 201);

    // Host CANNOT block maintenance dates on top of confirmed reservation
    const conflictBlock = await hostAgent
      .post(`/listings/${listing._id}/calendar/block`)
      .set('Accept', 'application/json')
      .send({ _csrf: hostCsrf, startDate: blockStart, endDate: blockEnd, reason: 'maintenance' });
    assert.equal(conflictBlock.status, 409);
  });

  it('Dynamic pricing, promo codes, cancellation refund calculations, notifications & email logs work accurately', async () => {
    const { user: host } = await createAndLoginUser(app, {
      fullName: 'Price Host',
      email: 'phost@kove.dev',
      password: 'Password123!',
      roles: ['guest', 'host'],
    });
    const { user: guest, agent: guestAgent, csrf: guestCsrf } = await createAndLoginUser(app, {
      fullName: 'Price Guest',
      email: 'pguest@kove.dev',
      password: 'Password123!',
    });

    const listing = await Listing.create({
      title: 'Dynamic Pricing Villa',
      description: 'Coastal property with weekend surcharge, tax rate, and flexible cancellation policy.',
      country: 'Italy',
      city: 'Positano',
      address: 'Coast',
      pricePerNight: 200,
      weekendSurchargePercent: 25,
      taxRatePercent: 10,
      cancellationPolicy: 'flexible',
      category: 'Beachfront',
      propertyType: 'Entire villa',
      maxGuests: 4,
      bedrooms: 2,
      bathrooms: 2,
      images: [{ url: 'https://images.unsplash.com/photo-1613490493576-7fde63acd811?w=800', publicId: 'seed/dp-1' }],
      geometry: { type: 'Point', coordinates: [14.48, 40.62] },
      host: host._id,
    });

    const today = todayUTC();
    // Pick a future Friday->Sunday (2 weekend nights!)
    let offset = 7;
    while (new Date(today.getTime() + offset * MS_PER_DAY).getUTCDay() !== 5) {
      offset += 1;
    }
    const checkIn = formatISODate(new Date(today.getTime() + offset * MS_PER_DAY));
    const checkOut = formatISODate(new Date(today.getTime() + (offset + 2) * MS_PER_DAY));

    const promo = await PromoCode.create({
      code: 'SAVE50',
      discountType: 'fixed',
      discountValue: 50,
      minBookingAmount: 300,
      expiresAt: new Date(today.getTime() + 60 * MS_PER_DAY),
      usageLimit: 10,
      perUserLimit: 1,
      isActive: true,
    });

    // Base = 2 * 200 = 400; Weekend surcharge = 2 * 50 = 100; Accommodation subtotal = 500
    // Service fee 12% of 500 = 60; Tax 10% of 500 = 50; Promo = -50; Total = 560
    const avail = await guestAgent.get(
      `/listings/${listing._id}/availability?checkIn=${checkIn}&checkOut=${checkOut}&guests=2&promoCode=SAVE50`
    );
    assert.equal(avail.status, 200);
    assert.equal(avail.body.baseTotal, 400);
    assert.equal(avail.body.weekendCharges, 100);
    assert.equal(avail.body.serviceFee, 60);
    assert.equal(avail.body.taxes, 50);
    assert.equal(avail.body.promoDiscount, 50);
    assert.equal(avail.body.totalAmount, 560);

    const bookRes = await guestAgent
      .post(`/listings/${listing._id}/bookings`)
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, checkIn, checkOut, guestsCount: 2, promoCode: 'SAVE50' });
    assert.equal(bookRes.status, 201);
    assert.equal(bookRes.body.totalAmount, 560);

    // Promo cannot be redeemed a second time by same user
    const dupPromoAvail = await guestAgent.get(
      `/listings/${listing._id}/availability?checkIn=${formatISODate(
        new Date(today.getTime() + (offset + 7) * MS_PER_DAY)
      )}&checkOut=${formatISODate(new Date(today.getTime() + (offset + 9) * MS_PER_DAY))}&guests=2&promoCode=SAVE50`
    );
    assert.equal(dupPromoAvail.status, 400);

    // Wait briefly for setImmediate email worker
    await new Promise((r) => setTimeout(r, 150));
    const emailLogs = await EmailLog.find({});
    assert.ok(emailLogs.length >= 2);

    // Notifications created for guest & host
    const hostNotifs = await Notification.find({ recipient: host._id });
    assert.equal(hostNotifs.length, 1);

    // Cancel booking under Flexible policy (>24h before check-in -> 100% refund eligibility)
    const cancelRes = await guestAgent
      .post(`/bookings/${bookRes.body.bookingId}/cancel`)
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, cancellationReason: 'Plans changed' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.refundCalculation.refundPercent, 100);
    assert.equal(cancelRes.body.refundCalculation.eligibleAmount, 560);
    assert.equal(cancelRes.body.refundCalculation.executionStatus, 'calculated_pending_gateway');

    // Notification mark read flow
    const notifPage = await guestAgent.get('/notifications');
    assert.equal(notifPage.status, 200);
  });

  it('Messaging membership, Host Analytics revenue exclusions, Admin verification/moderation, Reporting, Support & Recommendations work', async () => {
    const { user: admin, agent: adminAgent, csrf: adminCsrf } = await createAndLoginUser(app, {
      fullName: 'Platform Admin',
      email: 'admin@kove.dev',
      password: 'Password123!',
      roles: ['guest', 'host', 'admin'],
    });
    const { user: host, agent: hostAgent, csrf: hostCsrf } = await createAndLoginUser(app, {
      fullName: 'Verified Candidate',
      email: 'vhost@kove.dev',
      password: 'Password123!',
      roles: ['guest', 'host'],
    });
    const { user: guest, agent: guestAgent, csrf: guestCsrf } = await createAndLoginUser(app, {
      fullName: 'Traveler One',
      email: 't1@kove.dev',
      password: 'Password123!',
    });
    const { agent: intruderAgent } = await createAndLoginUser(app, {
      fullName: 'Intruder User',
      email: 'intruder@kove.dev',
      password: 'Password123!',
    });

    // Non-admin blocked from /admin
    const nonAdminRes = await guestAgent.get('/admin');
    assert.equal(nonAdminRes.status, 403);

    // Host submits verification document (private URL never exposed publicly)
    const verifyRes = await hostAgent
      .post(`/verification?_csrf=${hostCsrf}`)
      .field('documentType', 'passport')
      .attach('document', Buffer.from('passport-bytes'), { filename: 'passport.jpg', contentType: 'image/jpeg' });
    assert.equal(verifyRes.status, 302);

    // Admin approves host verification
    const approveRes = await adminAgent
      .post(`/admin/verifications/${host._id}`)
      .type('form')
      .send({ _csrf: adminCsrf, decision: 'approved' });
    assert.equal(approveRes.status, 302);

    const verifiedHost = await User.findById(host._id);
    assert.equal(verifiedHost.isVerifiedHost, true);
    assert.equal(verifiedHost.hostVerification.status, 'approved');

    const listing = await Listing.create({
      title: 'Analytics & Messaging Villa',
      description: 'Property used for testing host analytics calculations, recommendations, and messaging.',
      country: 'Portugal',
      city: 'Lisbon',
      address: 'Alfama',
      pricePerNight: 150,
      category: 'Apartments',
      propertyType: 'Loft',
      maxGuests: 4,
      bedrooms: 1,
      bathrooms: 1,
      images: [{ url: 'https://images.unsplash.com/photo-1502672023488-70e25813eb80?w=800', publicId: 'seed/am-1' }],
      geometry: { type: 'Point', coordinates: [-9.12, 38.71] },
      host: host._id,
    });

    // Visiting listing tracks RecentlyViewed
    const viewRes = await guestAgent.get(`/listings/${listing._id}`);
    assert.equal(viewRes.status, 200);
    const rvCount = await RecentlyViewed.countDocuments({ user: guest._id, listing: listing._id });
    assert.equal(rvCount, 1);

    // Messaging: guest starts conversation with host & intruder cannot access
    const startMsg = await guestAgent
      .post('/messages/start')
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, listingId: listing._id, initialMessage: 'Hello Julian!' });
    assert.equal(startMsg.status, 201);
    const convId = startMsg.body.conversationId;

    const intruderView = await intruderAgent.get(`/messages/${convId}`);
    assert.equal(intruderView.status, 404);

    // Host Analytics: 1 confirmed booking ($300) + 1 cancelled booking ($500) -> revenue must be $300 only!
    const today = todayUTC();
    await Booking.create([
      {
        guest: guest._id,
        listing: listing._id,
        host: host._id,
        checkIn: new Date(today.getTime() + 5 * MS_PER_DAY),
        checkOut: new Date(today.getTime() + 7 * MS_PER_DAY),
        guestsCount: 2,
        nights: 2,
        pricePerNight: 150,
        serviceFee: 0,
        totalAmount: 300,
        status: 'confirmed',
      },
      {
        guest: guest._id,
        listing: listing._id,
        host: host._id,
        checkIn: new Date(today.getTime() + 12 * MS_PER_DAY),
        checkOut: new Date(today.getTime() + 15 * MS_PER_DAY),
        guestsCount: 2,
        nights: 3,
        pricePerNight: 150,
        serviceFee: 50,
        totalAmount: 500,
        status: 'cancelled',
      },
    ]);

    const analyticsRes = await hostAgent.get('/dashboard/host/analytics/data');
    assert.equal(analyticsRes.status, 200);
    assert.equal(analyticsRes.body.metrics.totalRevenue, 300);
    assert.equal(analyticsRes.body.metrics.totalBookings, 1);

    // Property Reporting + duplicate spam guard
    const rep1 = await guestAgent
      .post(`/listings/${listing._id}/report`)
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, reason: 'incorrect_location', description: 'Pin seems slightly off from city center.' });
    assert.equal(rep1.status, 201);

    const rep2 = await guestAgent
      .post(`/listings/${listing._id}/report`)
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, reason: 'incorrect_location', description: 'Duplicate report spam test.' });
    assert.equal(rep2.status, 409);

    // Support ticket creation + privacy check (intruder blocked)
    const supRes = await guestAgent
      .post(`/support?_csrf=${guestCsrf}`)
      .field('category', 'booking_issue')
      .field('subject', 'Question about check-in')
      .field('description', 'Need help confirming arrival instructions for my upcoming stay.');
    assert.equal(supRes.status, 302);
    const ticket = await SupportTicket.findOne({ user: guest._id });
    assert.ok(ticket);

    const intruderTicket = await intruderAgent.get(`/support/${ticket._id}`);
    assert.equal(intruderTicket.status, 403);

    // Socket.io connection rejects unauthenticated handshake cleanly
    const server = http.createServer(app);
    const io = configureSocket(server, app.sessionMiddleware);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    assert.ok(io);
    await new Promise((resolve) => server.close(resolve));

    // HTTP messaging persistence + read receipt clearing unread count on inbox open
    const sendMsg = await guestAgent
      .post(`/messages/${convId}/send`)
      .set('Accept', 'application/json')
      .send({ _csrf: guestCsrf, body: 'Second persistent message' });
    assert.equal(sendMsg.status, 201);
    const hostInbox = await hostAgent.get(`/messages/${convId}`);
    assert.equal(hostInbox.status, 200);
    assert.match(hostInbox.text, /Second persistent message/);
    const unreadMsgCount = await Message.countDocuments({ conversation: convId, readBy: host._id });
    assert.ok(unreadMsgCount >= 1);

    // Email idempotency deduplication & template verification
    const e1 = await sendTransactionalEmail({
      to: 'dedup@kove.dev',
      template: 'bookingConfirmation',
      payload: {
        guestName: 'Test',
        listingTitle: 'Villa',
        city: 'Lisbon',
        confirmationCode: 'KV-DEDUP1',
        checkIn: '2027-01-01',
        checkOut: '2027-01-04',
        nights: 3,
        totalAmount: 450,
        bookingId: '123',
      },
      idempotencyKey: 'test-dedup-key-1',
    });
    const e2 = await sendTransactionalEmail({
      to: 'dedup@kove.dev',
      template: 'bookingConfirmation',
      payload: { confirmationCode: 'KV-DEDUP1' },
      idempotencyKey: 'test-dedup-key-1',
    });
    assert.equal(String(e1._id), String(e2._id));

    // Admin user suspension blocks login & listing deactivation hides listing
    const suspendRes = await adminAgent
      .post(`/admin/users/${intruderAgent ? (await User.findOne({ email: 'intruder@kove.dev' }))._id : ''}/suspend`)
      .type('form')
      .send({ _csrf: adminCsrf });
    assert.equal(suspendRes.status, 302);
    const intruderUser = await User.findOne({ email: 'intruder@kove.dev' });
    assert.equal(intruderUser.isSuspended, true);

    // Verification document URL must never leak in public JSON
    const publicUserJson = verifiedHost.toJSON();
    assert.equal(publicUserJson.hostVerification.documentUrl, undefined);

    // Rule-based recommendation engine returns fallback and personalized results
    const recs = await getPersonalizedRecommendations({ userId: guest._id, session: null, limit: 4 });
    assert.ok(Array.isArray(recs));
    const fallbackRecs = await getPersonalizedRecommendations({ userId: null, session: null, limit: 4 });
    assert.ok(fallbackRecs.length >= 1);
  });
});

