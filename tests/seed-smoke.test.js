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

  it('seeds 24 listings and renders all Kove 1.0 & 2.0 pages without error', async () => {
    assert.equal(seeded.listings.length, 24);
    const activeCount = await Listing.countDocuments({ isActive: true });
    assert.equal(activeCount, 24);

    const publicRoutes = [
      '/',
      '/listings',
      '/listings?sort=price_asc&page=2',
      '/about',
      '/help',
      '/privacy',
      '/terms',
      '/become-host',
      '/login',
      '/register',
      '/forgot-password',
      '/robots.txt',
      '/sitemap.xml',
      '/health',
    ];
    for (const route of publicRoutes) {
      const res = await request(app).get(route);
      assert.equal(res.status, 200, `Expected 200 for ${route}, got ${res.status}`);
    }

    const firstId = seeded.listings[0]._id;
    const detailRes = await request(app).get(`/listings/${firstId}`);
    assert.equal(detailRes.status, 200);
    assert.match(detailRes.text, /Cliffside Limestone Villa/);

    const notFoundRes = await request(app).get('/nonexistent-page-xyz');
    assert.equal(notFoundRes.status, 404);

    // Host routes
    const hostAgent = request.agent(app);
    const loginPage = await hostAgent.get('/login');
    const csrf = /name="_csrf" value="([^"]+)"/.exec(loginPage.text)[1];
    await hostAgent.post('/login').type('form').send({
      _csrf: csrf,
      email: 'host@kove.dev',
      password: 'HostDemo!2026',
    });

    for (const hRoute of [
      '/dashboard/host',
      '/dashboard/host/calendar',
      '/dashboard/host/analytics',
      '/verification',
      '/messages',
      '/notifications',
      '/support',
    ]) {
      const res = await hostAgent.get(hRoute);
      assert.equal(res.status, 200, `Expected 200 for ${hRoute}, got ${res.status}`);
    }

    // Guest routes
    const guestAgent = request.agent(app);
    const gLoginPage = await guestAgent.get('/login');
    const gCsrf = /name="_csrf" value="([^"]+)"/.exec(gLoginPage.text)[1];
    await guestAgent.post('/login').type('form').send({
      _csrf: gCsrf,
      email: 'guest@kove.dev',
      password: 'GuestDemo!2026',
    });

    for (const gRoute of ['/dashboard/guest', '/wishlist', '/messages', '/notifications', '/support']) {
      const res = await guestAgent.get(gRoute);
      assert.equal(res.status, 200, `Expected 200 for ${gRoute}, got ${res.status}`);
    }

    // Admin routes
    const adminAgent = request.agent(app);
    const aLoginPage = await adminAgent.get('/login');
    const aCsrf = /name="_csrf" value="([^"]+)"/.exec(aLoginPage.text)[1];
    await adminAgent.post('/login').type('form').send({
      _csrf: aCsrf,
      email: 'admin@kove.dev',
      password: 'AdminDemo!2026',
    });

    const adminRes = await adminAgent.get('/admin');
    assert.equal(adminRes.status, 200);
    assert.match(adminRes.text, /Kove Admin Console/);
  });
});
