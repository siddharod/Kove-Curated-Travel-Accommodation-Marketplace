# Kove — Curated Travel Accommodation Marketplace

<p align="center">
  <strong>Discover extraordinary stays. Create unforgettable journeys.</strong>
</p>

<p align="center">
  A full-stack travel accommodation marketplace designed to make discovering, listing and booking unique stays seamless.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-20%2B-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js"/>
  <img src="https://img.shields.io/badge/Express.js-4.x-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express"/>
  <img src="https://img.shields.io/badge/MongoDB-Database-47A248?style=for-the-badge&logo=mongodb&logoColor=white" alt="MongoDB"/>
  <img src="https://img.shields.io/badge/EJS-Templates-B4CA65?style=for-the-badge" alt="EJS"/>
  <img src="https://img.shields.io/badge/Cloudinary-Media%20Storage-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white" alt="Cloudinary"/>
</p>

<p align="center">
  <a href="https://github.com/siddharod/Kove-Curated-Travel-Accommodation-Marketplace">Repository</a> •
  <a href="#features">Features</a> •
  <a href="#installation">Installation</a> •
  <a href="#environment-variables">Configuration</a> •
  <a href="#testing">Testing</a>
</p>

---

## Overview

**Kove** is a full-stack travel accommodation marketplace inspired by modern hospitality platforms.

It provides a platform where travelers can discover accommodations, explore destinations, make reservations, manage their trips and interact with hosts. Property owners can publish listings, manage availability, handle reservations and monitor their property performance.

Built using Node.js, Express.js, MongoDB, Mongoose and EJS, Kove focuses on real-world application architecture, secure authentication, reliable booking workflows, database consistency and an intuitive user experience.

The platform combines a modern boutique-hospitality design system with a complete light/dark theme experience.

## Features

### 1. Authentication & User Management
- Secure registration and login using Passport.js.
- Password hashing using bcryptjs.
- MongoDB-backed session management.
- Guest, Host and Admin role-based access.
- Email verification and password reset.
- Account suspension and access control.
- Persistent user preferences.

### 2. Property Listings & Management
- Create, browse, edit and delete property listings.
- Multiple image uploads using Cloudinary.
- Image validation and optimization.
- Property ownership verification.
- Property categories and amenities.
- Location and coordinate management.
- Property ratings and review counts.

### 3. Advanced Search & Discovery
- Search properties by destination.
- Filter by price range and guest capacity.
- Filter by property type and category.
- Search by amenities and ratings.
- Date-based availability filtering.
- Sorting and pagination.
- Recently viewed properties.
- Personalized rule-based recommendations.

### 4. Booking & Reservation Management
- Complete guest reservation workflow.
- Server-side booking validation.
- Check-in and check-out date management.
- Booking confirmation and cancellation.
- Unique booking confirmation codes.
- Double-booking prevention.
- Atomic date locking using MongoDB indexes.
- Booking history and reservation management.

### 5. Host Availability Calendar
- Interactive monthly availability calendar.
- Display confirmed reservations.
- Block custom maintenance dates.
- Unblock manually reserved dates.
- Prevent conflicting reservations.
- Synchronize calendar availability with the booking engine.

### 6. Dynamic Pricing & Promo Codes
- Nightly accommodation pricing.
- Weekend and seasonal pricing.
- Special date pricing.
- Service fee calculations.
- Configurable occupancy taxes.
- Fixed and percentage-based discounts.
- Promo code expiry and usage restrictions.
- Transparent checkout price breakdown.

### 7. Cancellation & Refund Management
- Flexible, Moderate and Strict cancellation policies.
- Configurable cancellation conditions.
- Refund eligibility calculation.
- Cancellation reason and history.
- Booking-level policy snapshots.
- Clear distinction between refund eligibility and actual payment execution.

### 8. Real-Time Guest–Host Messaging
- Real-time communication using Socket.io.
- Persistent conversation history.
- Listing and booking-related conversations.
- Online/offline indicators.
- Read receipts.
- Unread message indicators.
- Secure conversation access.

### 9. Notification Centre & Email
- Persistent in-app notifications.
- Real-time notification updates.
- Booking confirmation alerts.
- Cancellation notifications.
- New message notifications.
- Host reservation alerts.
- Email verification and password reset.
- Transactional booking emails.
- Booking reminders and delivery logging.

### 10. Reviews & Ratings
- Reviews restricted to completed stays.
- One review per eligible booking.
- Rating system from 1 to 5.
- Review editing and deletion.
- Automatic average rating calculation.
- Review count aggregation.

### 11. Wishlist
- Save favourite properties.
- Remove saved properties.
- Persistent wishlist storage.
- Duplicate prevention.
- AJAX-based interaction with form fallback.

### 12. Admin Dashboard
- Platform-level overview.
- User and host management.
- Listing moderation.
- Booking overview.
- Host verification management.
- Promotional campaign management.
- Property safety reports.
- Support ticket management.

### 13. Host Verification
- Host identity verification workflow.
- Secure document submission.
- Verification status tracking.
- Admin approval and rejection.
- Private verification document access.

### 14. Host Analytics
- Monthly revenue statistics.
- Booking trends.
- Occupancy rate.
- Average property ratings.
- Most popular properties.
- Upcoming reservations.
- Interactive charts using Chart.js.

### 15. Safety & Support
- Report suspicious or misleading listings.
- Property safety reports.
- Duplicate report prevention.
- Customer support centre.
- Support ticket submission.
- Ticket status and resolution history.
- Optional screenshot attachments.

### 16. Multi-Currency & Recommendations
- Multiple currency display options.
- Exchange-rate-based conversion.
- Currency preference management.
- Base-currency settlement transparency.
- Recently viewed accommodations.
- Similar property recommendations.
- Destination and preference-based discovery.

### 17. Interactive Maps
- Leaflet-based interactive maps.
- OpenStreetMap-compatible map tiles.
- Property location markers.
- Interactive map exploration.
- Draggable location selection.
- Privacy-preserving approximate location display.
- Exact address visibility restricted to authorized users.

### 18. Dark & Light Mode
- Premium boutique-hospitality design.
- Light mode and dark mode.
- System theme detection.
- Persistent theme preference.
- Theme synchronization for authenticated users.
- Theme-aware dashboards, calendars, charts and maps.
- Responsive desktop and mobile layouts.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | HTML5, CSS3, JavaScript, EJS |
| UI Framework | Bootstrap 5.3, Bootstrap Icons |
| Backend | Node.js, Express.js |
| Database | MongoDB, Mongoose |
| Authentication | Passport.js, Passport Local |
| Session Management | Express Session, Connect Mongo |
| Password Security | bcryptjs |
| Image Storage | Cloudinary, Multer |
| Real-Time Communication | Socket.io |
| Email | Nodemailer, SMTP |
| Data Visualization | Chart.js |
| Maps | Leaflet, OpenStreetMap-compatible tiles |
| Validation | Joi |
| Security | Helmet, CSRF protection, Rate Limiting, NoSQL Sanitization |
| Testing | Node.js Test Runner, Supertest, MongoDB Memory Server |
| Deployment | Render, MongoDB Atlas, Cloudinary |

## Application Architecture

Kove follows the **Model–View–Controller (MVC)** architecture to maintain modularity and separation of concerns.

```text
KOVE/
│
├── config/
│   ├── database.js
│   ├── passport.js
│   ├── cloudinary.js
│   └── environment.js
│
├── controllers/
│   ├── authController.js
│   ├── listingController.js
│   ├── bookingController.js
│   ├── reviewController.js
│   └── dashboardController.js
│
├── models/
│   ├── User.js
│   ├── Listing.js
│   ├── Booking.js
│   ├── BookedDate.js
│   ├── Review.js
│   └── Wishlist.js
│
├── routes/
│   ├── authRoutes.js
│   ├── listingRoutes.js
│   ├── bookingRoutes.js
│   └── reviewRoutes.js
│
├── middleware/
│   ├── authentication.js
│   ├── authorization.js
│   ├── validation.js
│   ├── csrf.js
│   └── errorHandler.js
│
├── utils/
│   ├── AppError.js
│   ├── catchAsync.js
│   ├── dateUtils.js
│   └── cloudinaryService.js
│
├── views/
│   ├── layouts/
│   ├── includes/
│   ├── listings/
│   ├── users/
│   ├── bookings/
│   └── dashboards/
│
├── public/
│   ├── css/
│   ├── js/
│   └── images/
│
├── init/
│   └── seed.js
│
├── tests/
│
├── app.js
├── server.js
├── package.json
├── .env.example
└── README.md
```

*Note: This is a conceptual architecture overview. Refer to the actual repository for the complete and current file structure.*

---

## Database Design

Kove uses MongoDB with Mongoose for data modeling and database operations.

| Collection | Purpose |
|---|---|
| Users | User accounts, roles and preferences |
| Listings | Accommodation details and property information |
| Bookings | Reservations, pricing and booking status |
| BookedDates | Reservation date locking |
| BlockedDates | Host-managed maintenance dates |
| Reviews | Guest reviews and ratings |
| Wishlists | Saved properties |
| Conversations | Guest–host conversations |
| Messages | Persistent chat messages |
| Notifications | In-app notifications |
| EmailLogs | Email delivery and duplicate prevention |
| SupportTickets | Customer support requests |

Additional collections support reporting, host verification, promo codes and other marketplace workflows.

## Installation

### Prerequisites

Install the following:

- Node.js 20 or later.
- npm.
- MongoDB local instance or MongoDB Atlas account.
- Cloudinary account.

### 1. Clone the repository

```bash
git clone https://github.com/siddharod/Kove-Curated-Travel-Accommodation-Marketplace.git
```

### 2. Navigate to the project directory

```bash
cd Kove-Curated-Travel-Accommodation-Marketplace
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file using the provided example:

```bash
cp .env.example .env
```

Configure the required credentials.

### 5. Seed the database

```bash
npm run seed
```

This initializes sample property listings and development demo accounts.

### 6. Start the development server

```bash
npm run dev
```

Open your browser:

```text
http://localhost:3000
```

---

## Environment Variables

Create a `.env` file in the project root.

```env
# Application
NODE_ENV=development
PORT=3000
APP_URL=http://localhost:3000

# MongoDB
MONGODB_URI=your_mongodb_connection_string

# Session Security
SESSION_SECRET=your_strong_random_secret

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
CLOUDINARY_FOLDER=kove_listings

# Transactional Email
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
EMAIL_FROM=

# Currency Conversion
FX_API_URL=https://api.frankfurter.app/latest?from=USD

# Map Tiles
MAPTILER_API_KEY=
```

**Security Note:**
- Never upload `.env` to GitHub.
- Use `.env.example` to document required configuration.
- Never expose Cloudinary API secrets or database credentials.
- Keep production session secrets strong and unique.
- Restrict API keys to the necessary domains and services where supported.

---

## Development Demo Accounts

The development seed script provides demo accounts for testing different roles.

| Role | Email | Password |
|---|---|---|
| Guest | guest@kove.dev | GuestDemo!2026 |
| Host | host@kove.dev | HostDemo!2026 |
| Admin | admin@kove.dev | AdminDemo!2026 |

These credentials are intended exclusively for local development. Never deploy demo credentials as production accounts.

## Testing

Kove includes automated tests using Node.js's built-in test runner, Supertest and MongoDB Memory Server.

Run the test suite:

```bash
npm test
```

Tests cover core application workflows, including:

- Authentication and authorization.
- CSRF protection.
- Listing CRUD operations.
- Ownership verification.
- Search and filtering.
- Booking and date conflicts.
- Review management.
- Wishlist functionality.
- Dashboard rendering.
- Additional marketplace workflows.

## Security Implementation

Security is an important part of Kove's architecture.

Implemented protections include:

- Password hashing with bcryptjs.
- Secure session management.
- HTTP-only session cookies.
- Role-based authorization.
- CSRF protection.
- Helmet security headers and Content Security Policy.
- Rate limiting.
- Joi server-side validation.
- NoSQL operator sanitization.
- Listing ownership verification.
- Secure image upload validation.
- Private host verification documents.
- Safe error handling.

## Deployment

Kove is structured for deployment using:

- **Application Hosting:** Render
- **Database:** MongoDB Atlas
- **Image Storage:** Cloudinary
- **Email:** SMTP-compatible transactional email provider

### Deployment steps

1. Push the latest project code to GitHub.
2. Create a MongoDB Atlas cluster.
3. Configure the MongoDB database user and network access.
4. Configure Cloudinary credentials.
5. Create a Render Web Service.
6. Connect the GitHub repository.
7. Configure build and start commands.
8. Add production environment variables.
9. Deploy and verify the application.

**Build Command**

```bash
npm install
```

**Start Command**

```bash
npm start
```

Set `NODE_ENV=production` and configure `APP_URL` with your deployed application URL.

Never use development demo credentials in production.

## Future Enhancements

Potential areas for further development include:

- Payment gateway integration with verified webhooks.
- Automated refund execution.
- Advanced recommendation algorithms.
- Multilingual support.
- Enhanced property discovery.
- Additional accessibility improvements.
- Expanded integration and load testing.

## Learning Outcomes

Building Kove involves practical experience with:

- Full-stack web application development.
- RESTful routing and MVC architecture.
- MongoDB data modeling and aggregation.
- Authentication and role-based authorization.
- Cloud-based image storage.
- Secure CRUD operations.
- Booking concurrency and database consistency.
- Real-time communication.
- Transactional email workflows.
- Server-side validation and security.
- Automated testing and deployment.



---

<p align="center">
  <strong>Kove — Curated stays, effortlessly booked.</strong>
</p>

<p align="center">
  Built with a focus on thoughtful design, reliable engineering and better travel experiences.
</p>
