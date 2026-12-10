# Kove 2.0 — Curated Travel Accommodation Marketplace

Kove is a full-stack, boutique-hospitality travel accommodation marketplace built with server-side rendering (**EJS** + **Bootstrap 5**), **Node.js**, **Express.js**, **MongoDB/Mongoose**, **Passport.js**, **Socket.io**, **Nodemailer**, **Chart.js**, **Cloudinary**, and **Leaflet + OpenStreetMap**.

---

## Implemented Capabilities (Kove 1.0 + 2.0)

### 1. Boutique UI/UX & Complete Dark/Light Theme System
- **Modern Boutique Hospitality Design System**: Warm Alabaster light mode (`#FAFAF8` / `#FFFFFF` / `#D94E34`) and Deep Evening dark mode (`#171B19` / `#232A26` / `#E58A70`) using `Plus Jakarta Sans` + `Inter`.
- **Zero-Flash Theme Resolution**: Synchronous `public/js/theme-init.js` sets `data-theme` and `data-bs-theme` before paint; supports `Light`, `Dark`, and `System Auto`, persisted in `localStorage` and synchronized to MongoDB `User.preferences.theme`.
- All components (navbar, dropdowns, forms, cards, modals, tables, calendars, chat, Chart.js graphs, and Leaflet maps) adapt cleanly across both themes.

### 2. Authentication, Email Verification & Host Verification
- **Passport.js (`passport-local`)** with `bcryptjs` (12 salt rounds), MongoDB-backed sessions (`connect-mongo`), account suspension checks, and dual-role (`guest` / `host` / `admin`) authorization.
- **Email Verification & Password Reset**: SHA-256 hashed expiring tokens sent asynchronously via Nodemailer.
- **Host Identity Verification**: Hosts submit identity/ownership documents stored in Cloudinary with authenticated access settings; private document URLs are never exposed publicly and are inspected strictly through admin-only routes (`/admin/verifications/:userId/document`).

### 3. Host Availability Calendar & Concurrency-Safe Bookings
- **Interactive Monthly Calendar (`/dashboard/host/calendar`)**: Displays confirmed bookings (`BookedDate`) and custom maintenance/owner blocks (`BlockedDate`).
- **Conflict Guards**: Hosts cannot block dates over confirmed reservations, and guests cannot book blocked dates.
- **Double-Booking Prevention**: Multi-document MongoDB transactions (when supported) paired with `BookedDate` atomic unique compound indexing `{ listing, dateKey }`.

### 4. Dynamic Pricing, Promo Codes & Advanced Cancellation Policies
- **Server-Computed Price Breakdown**: Base nightly rate, seasonal overrides, special date overrides, Fri–Sat weekend surcharge %, 12% service fee, configurable occupancy tax %, and validated promo discounts.
- **Promo Code Engine**: Admin-managed percentage or fixed discounts with expiry dates, minimum spend, max discount cap, global usage cap, and per-user redemption limits.
- **Cancellation Policies (`Flexible` / `Moderate` / `Strict`)**: Snapshotted on every booking; cancellation calculates exact refund eligibility (`calculated_pending_gateway` or `no_refund_eligible`) without falsely claiming payment gateway execution.

### 5. Real-Time Messaging, Persistent Notifications & Transactional Emails
- **Socket.io Messaging (`/messages`)**: Session-authenticated connections, strict conversation membership checks, rate limiting, persistent history, live online/offline status, read receipts, and unread badges.
- **In-App Notification Centre (`/notifications`)**: Live navbar bell push via Socket.io, mark-read, mark-all-read, and delete actions.
- **Transactional Emails**: Nodemailer HTML templates for verification, password resets, booking confirmations, new host reservations, cancellations, trip reminders, and offline message alerts with `EmailLog` idempotency deduplication and retry logic.

### 6. Admin Console, Safety Reporting, Support Centre & Analytics
- **Admin Dashboard (`/admin`)**: Platform KPIs, host verification review queue, user suspension, listing moderation, promo code campaigns, property safety reports (with duplicate-spam prevention), and support ticket responses.
- **Support Centre (`/support`)**: User-scoped ticket submission with optional Cloudinary screenshot attachments and resolution history.
- **Host Analytics Dashboard (`/dashboard/host/analytics`)**: Real MongoDB aggregations for monthly revenue, booking volume, occupancy rate, average rating, and top properties (strictly excluding `cancelled` bookings from revenue) powered by theme-aware **Chart.js** charts.
- **Discovery & SEO**: Recently viewed tracking, rule-based MongoDB recommendations, multi-currency display switcher (live Frankfurter FX cache with USD settlement transparency), Open Graph meta tags, `/sitemap.xml`, and `/robots.txt`.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JS, EJS (`ejs-mate`), Bootstrap 5.3, Bootstrap Icons, Leaflet 1.9 + OpenStreetMap, Chart.js 4.4 |
| **Backend** | Node.js (20+), Express.js 4, Socket.io 4, Mongoose 8, Joi, Multer 2.x, Nodemailer, Method-Override |
| **Auth & Security** | Passport.js, Passport-Local, bcryptjs, express-session, connect-mongo, Helmet CSP, express-rate-limit, Synchronizer CSRF, NoSQL Sanitizer |
| **Media & Storage** | MongoDB / MongoDB Atlas, Cloudinary |
| **Testing** | Node.js test runner (`node --test`), Supertest, MongoDB Memory Server |

---

## Local Setup & Environment Variables

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and configure:
   - `MONGODB_URI`, `SESSION_SECRET` (32+ chars in production)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - Optional transactional email (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — compatible with Resend SMTP or any SMTP provider; defaults to non-blocking JSON transport in dev/test when omitted)
   - Optional `FX_API_URL` (defaults to `https://api.frankfurter.app/latest?from=USD`)
3. Seed sample data (24 listings, demo guest/host/admin, promo `WELCOME10`, sample messages & maintenance block):
   ```bash
   npm run seed
   ```
4. Start the server:
   ```bash
   npm run dev
   ```

---

## Development Demo Credentials

> Demo quick-fill buttons on `/login` are only rendered when `NODE_ENV !== 'production'`.

- **Guest:** `guest@kove.dev` / `GuestDemo!2026`
- **Host:** `host@kove.dev` / `HostDemo!2026`
- **Admin:** `admin@kove.dev` / `AdminDemo!2026`

---

## Running Automated Tests

```bash
npm test
```

Runs `tests/marketplace.test.js`, `tests/kove2.test.js`, and `tests/seed-smoke.test.js` against an isolated `mongodb-memory-server` instance.

---

## Deployment (MongoDB Atlas + Cloudinary + Render)

- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Required Production Env Vars:** `NODE_ENV=production`, `MONGODB_URI`, `SESSION_SECRET`, `APP_URL`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`.
