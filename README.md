# Kove — Curated Travel Accommodation Marketplace

Kove is a full-stack, production-structured travel accommodation marketplace inspired by Airbnb. Built with server-side rendering (**EJS** + **Bootstrap 5**), **Node.js**, **Express.js**, **MongoDB/Mongoose**, **Passport.js**, **Cloudinary**, and **Leaflet + OpenStreetMap**, Kove implements real-world marketplace business logic including concurrency-safe reservations, verified-stay reviews, role-aware dashboards, and privacy-preserving maps.

---

## Key Features

- **Editorial Design System & Responsive UI**: Custom neutral palette (`#FAFAF8` / `#18181B` / `#D94E34`), `Plus Jakarta Sans` + `Inter` typography, reusable EJS partials, accessible forms, confirmation modals, and responsive grids across desktop, tablet, and mobile.
- **Complete Authentication & Role System**:
  - Passport.js (`passport-local`) with `bcryptjs` password hashing (12 rounds) and MongoDB-backed sessions (`connect-mongo`).
  - Dual capability: users register as travelers (`guest`) or hosts (`guest` + `host`), or upgrade via `/become-host` without trusting client-supplied role data.
- **Listing Management & Cloudinary Media Pipeline**:
  - Multi-image uploads via Multer 2.x memory storage + Cloudinary `upload_stream` optimization.
  - Format & size validation (JPG, PNG, WebP, AVIF up to 5 MB), individual image removal on edit, automatic Cloudinary cleanup on update/delete, and rollback on upload failure.
  - Ownership middleware blocking non-owners and preventing deletion of listings with active upcoming reservations.
- **Database-Driven Search & Discovery**:
  - Real MongoDB queries across destination text, date availability (`BookedDate` exclusion), guest capacity, min/max price, category, property type, minimum rating, and multi-amenity `$all` matching.
  - Sorting (`featured`, `price_asc`, `price_desc`, `rating_desc`, `newest`), pagination, query persistence, and empty states.
- **Concurrency-Safe Booking Engine**:
  - Server-side validation (UTC-normalized dates, non-past check-in, check-out > check-in, guest capacity, non-self-booking) and server-computed pricing (nightly rate + 12% service fee).
  - Double-booking prevention using MongoDB multi-document transactions (when supported on Atlas/replica sets) paired with a `BookedDate` atomic unique compound index `{ listing, dateKey }` lock.
  - Instant cancellation releasing locked dates back into availability.
- **Verified Reviews & Persistent Wishlist**:
  - Only guests with completed stays can submit reviews; duplicate reviews per booking are blocked at both application and schema index levels (`unique: true`).
  - Listing `averageRating` and `reviewCount` automatically recalculate via MongoDB aggregation on review create/update/delete.
  - Progressive-enhancement AJAX + form-fallback wishlist toggling with unique `(user, listing)` index.
- **Guest & Host Dashboards**:
  - **Guest Dashboard**: Upcoming trips, stay history, cancelled bookings, saved stays, reviews written, and profile settings.
  - **Host Dashboard**: KPI metrics (properties, total bookings, upcoming reservations, gross revenue, average rating), reservation management, property CRUD, and recent guest reviews.
- **Privacy-First Maps (Leaflet + OpenStreetMap)**:
  - Public listing detail pages show a 750 m approximate zone circle; exact street addresses (`select: false` by default) are revealed only to the host and confirmed guests on their booking receipt.
  - Multi-marker interactive exploration map on `/listings` and draggable coordinate pin picker on create/edit forms.
- **Security Hardening**:
  - Helmet CSP headers, HTTP-only `SameSite=Lax` cookies, `trust proxy` + `secure` cookies in production, Synchronizer CSRF tokens (`crypto.timingSafeEqual`), recursive NoSQL operator sanitization, Joi validation, rate limiting, and safe error handling.

---

## Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3, Vanilla JS, EJS (`ejs-mate`), Bootstrap 5.3, Bootstrap Icons, Leaflet 1.9 + OpenStreetMap |
| **Backend** | Node.js (20+), Express.js 4, Mongoose 8, Joi, Multer 2.x, Method-Override |
| **Auth & Security** | Passport.js, Passport-Local, bcryptjs, express-session, connect-mongo, Helmet, express-rate-limit, custom CSRF & NoSQL sanitize |
| **Media & Storage** | MongoDB / MongoDB Atlas, Cloudinary |
| **Testing** | Node.js built-in test runner (`node --test`), Supertest, MongoDB Memory Server |

---

## Project Architecture (MVC)

```text
├── config/          # Environment validation, MongoDB connection, Passport, Cloudinary
├── controllers/     # Route business logic (auth, listings, bookings, reviews, wishlists, dashboards, pages)
├── models/          # Mongoose schemas (User, Listing, Booking, BookedDate, Review, Wishlist)
├── routes/          # Modular Express routers
├── middleware/      # Auth, ownership, CSRF, rate limiting, upload, sanitization, Joi validation, errors
├── utils/           # AppError, catchAsync, cloudinaryService, dateUtils, constants
├── views/           # EJS layouts, includes/partials, pages, listings, users, bookings, dashboards
├── public/          # Design system CSS, component CSS, client-side JS modules
├── init/            # Realistic sample data (24 global properties) and database seed script
├── tests/           # Automated integration & smoke test suites
├── app.js           # Express app factory
└── server.js        # Server entrypoint & graceful shutdown
```

---

## Database Design

1. **User**: `fullName`, `email` (unique), `passwordHash` (`select: false`), `roles` (`['guest']` / `['guest', 'host']`), `avatar`, `phone`, `location`, `bio`, `isVerifiedHost`.
2. **Listing**: `title`, `description`, `country`, `city`, `address` (public area), `exactAddress` (`select: false`), `pricePerNight`, `category`, `propertyType`, `maxGuests`, `bedrooms`, `bathrooms`, `amenities`, `images[]` (`url`, `publicId`), `geometry` (`2dsphere` GeoJSON Point), `host` (ref `User`), `averageRating`, `reviewCount`, `isFeatured`, `isActive`.
3. **Booking**: `guest`, `listing`, `host`, `checkIn`, `checkOut`, `guestsCount`, `nights`, `pricePerNight`, `serviceFee`, `totalAmount`, `status` (`confirmed` / `cancelled` / `completed`), `confirmationCode` (unique), `specialRequests`.
4. **BookedDate**: `listing`, `dateKey` (`YYYY-MM-DD`), `booking` — unique compound index `{ listing: 1, dateKey: 1 }` preventing double bookings atomically.
5. **Review**: `listing`, `author`, `booking` (unique), `rating` (1–5), `comment`.
6. **Wishlist**: `user`, `listing` — unique compound index `{ user: 1, listing: 1 }`.

---

## Local Setup & Installation

### 1. Prerequisites
- Node.js `>= 20.0.0`
- MongoDB (local MongoDB instance or MongoDB Atlas cluster)
- Cloudinary account (for uploading new property/avatar images)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and fill in your values:
```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `NODE_ENV` | `development` or `production` |
| `PORT` | Server port (default `3000`) |
| `APP_URL` | Public base URL (e.g. `http://localhost:3000`) |
| `MONGODB_URI` | MongoDB connection string |
| `SESSION_SECRET` | Cryptographically random secret (`>= 32` chars in production) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Cloudinary API secret |
| `CLOUDINARY_FOLDER` | Cloudinary upload folder (default `kove_listings`) |

### 4. Seed Sample Data (24 Listings + Demo Accounts)
```bash
npm run seed
```

### 5. Start Development Server
```bash
npm run dev
```
Visit `http://localhost:3000`.

---

## Development Demo Credentials

> **Note:** Demo quick-fill buttons on `/login` are only rendered when `NODE_ENV !== 'production'`.

- **Demo Guest:** `guest@kove.dev` / `GuestDemo!2026`
- **Demo Host:** `host@kove.dev` / `HostDemo!2026`

---

## Running Automated Tests

The test suite runs against an isolated in-memory MongoDB instance (`mongodb-memory-server`) and verifies authentication, CSRF enforcement, listing CRUD & ownership, concurrent double-booking prevention, search filters, verified-stay reviews, rating aggregation, wishlist persistence, dashboards, and full page rendering:

```bash
npm test
```

---

## Deployment Guide (MongoDB Atlas + Cloudinary + Render)

1. **MongoDB Atlas**: Create a free M0/M10 cluster, configure a database user, allow Render IP access (or `0.0.0.0/0` with strong credentials), and copy your `mongodb+srv://...` connection string.
2. **Cloudinary**: Copy your `Cloud Name`, `API Key`, and `API Secret` from the Cloudinary Console.
3. **Render (Web Service)**:
   - Connect your GitHub repository.
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Environment Variables:** Set `NODE_ENV=production`, `MONGODB_URI`, `SESSION_SECRET` (64-char random string), `APP_URL` (your Render URL), `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`.
   - `app.set('trust proxy', 1)` and `cookie.secure = true` are automatically enabled when `NODE_ENV=production`.

---

## Future Improvements

- Stripe PaymentIntents integration with webhook-confirmed payment capture.
- Host availability calendar UI for blocking custom maintenance dates.
- Real-time guest–host messaging with Socket.io.
- Transactional email notifications for booking confirmations and cancellations.

