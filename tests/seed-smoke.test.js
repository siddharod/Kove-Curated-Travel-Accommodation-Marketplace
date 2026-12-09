process.env.NODE_ENV = 'test';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const session = require('express-session');
const { MongoMemoryServer } = require('mongodb-memory-server');

const { connectDB, disconnectDB } = require('../config/db');
const { createApp } = require('../app');
const { seedDatabase } = require('../init/seed');
const Listing = require('../models/Listing');

describe('Seed & Full Page Rendering Smoke Suite', () => {
  let mongod;
  let app;
  let seeded;

  before(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();
    process.env.MONGODB_URI = uri;
    await connectDB(uri);
    seeded = await seedDatabase({ silent: true });
    app = createApp({
      mongodbUri: uri,
      sessionStore: new session.MemoryStore(),
    });
  });

  after(async () => {
    await disconnectDB();
    if (mongod) await mongod.stop();
  });

  it('seeds 24 listings and renders all public and authenticated pages without error', async () => {
    assert.equal(seeded.listings.length, 24);
    const activeCount = await Listing.countDocuments({ isActive: true });
    assert.equal(activeCount, 24);

    // Public pages
    const publicRoutes = ['/', '/listings', '/listings?sort=price_asc&page=2', '/about', '/help', '/privacy', '/terms', '/become-host', '/login', '/register', '/health'];
    for (const route of publicRoutes) {
      const res = await request(app).get(route);
      assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
    }

    // Listing detail page
    const firstId = seeded.listings[0]._id;
    const detailRes = await request(app).get(`/listings/${firstId}`);
    assert.equal(detailRes.status, 200);
    assert.match(detailRes.text, /Cliffside Limestone Villa/);

    // 404 page
    const notFoundRes = await request(app).get('/nonexistent-page-xyz');
    assert.equal(notFoundRes.status, 404);

    // Sign in as seeded demo host and verify host dashboard + edit page
    const hostAgent = request.agent(app);
    const loginPage = await hostAgent.get('/login');
    const csrf = /name="_csrf" value="([^"]+)"/.exec(loginPage.text)[1];
    const loginRes = await hostAgent.post('/login').type('form').send({
      _csrf: csrf,
      email: 'host@kove.dev',
      password: 'HostDemo!2026',
    });
    assert.equal(loginRes.status, 302);

    const hostDash = await hostAgent.get('/dashboard/host');
    assert.equal(hostDash.status, 200);
    assert.match(hostDash.text, /Host Dashboard/);

    // Sign in as seeded demo guest and verify guest dashboard + wishlist
    const guestAgent = request.agent(app);
    const gLoginPage = await guestAgent.get('/login');
    const gCsrf = /name="_csrf" value="([^"]+)"/.exec(gLoginPage.text)[1];
    await guestAgent.post('/login').type('form').send({
      _csrf: gCsrf,
      email: 'guest@kove.dev',
      password: 'GuestDemo!2026',
    });

    const guestDash = await guestAgent.get('/dashboard/guest');
    assert.equal(guestDash.status, 200);
    assert.match(guestDash.text, /Upcoming Bookings/);

    const wishRes = await guestAgent.get('/wishlist');
    assert.equal(wishRes.status, 200);
    assert.match(wishRes.text, /Saved Stays/);
  });
});

