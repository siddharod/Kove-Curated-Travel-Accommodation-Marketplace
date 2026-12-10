const User = require('../models/User');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const PromoCode = require('../models/PromoCode');
const PropertyReport = require('../models/PropertyReport');
const SupportTicket = require('../models/SupportTicket');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { createNotification } = require('../utils/notificationService');
const { queueTransactionalEmail } = require('../utils/emailService');
const { cloudinary, isCloudinaryConfigured } = require('../config/cloudinary');

exports.dashboard = catchAsync(async (req, res) => {
  const [
    totalUsers,
    totalHosts,
    totalGuests,
    totalListings,
    totalBookings,
    revenueAgg,
    users,
    listings,
    recentBookings,
    pendingVerifications,
    promoCodes,
    reports,
    tickets,
  ] = await Promise.all([
    User.countDocuments({}),
    User.countDocuments({ roles: 'host' }),
    User.countDocuments({ roles: 'guest' }),
    Listing.countDocuments({}),
    Booking.countDocuments({}),
    Booking.aggregate([
      { $match: { status: { $in: ['confirmed', 'completed'] } } },
      { $group: { _id: null, revenue: { $sum: '$totalAmount' } } },
    ]),
    User.find({}).sort({ createdAt: -1 }).limit(30).lean(),
    Listing.find({}).sort({ createdAt: -1 }).limit(30).populate('host', 'fullName email').lean(),
    Booking.find({})
      .sort({ createdAt: -1 })
      .limit(20)
      .populate('guest', 'fullName email')
      .populate('listing', 'title city')
      .lean(),
    User.find({ 'hostVerification.status': 'pending' }).sort({ 'hostVerification.submittedAt': 1 }).lean(),
    PromoCode.find({}).sort({ createdAt: -1 }).lean(),
    PropertyReport.find({})
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('listing', 'title city isActive')
      .populate('reporter', 'fullName email')
      .lean(),
    SupportTicket.find({})
      .sort({ createdAt: -1 })
      .limit(30)
      .populate('user', 'fullName email')
      .lean(),
  ]);

  const platformRevenue = revenueAgg.length > 0 ? revenueAgg[0].revenue : 0;

  res.render('admin/dashboard', {
    pageTitle: 'Admin Console · Kove',
    stats: {
      totalUsers,
      totalHosts,
      totalGuests,
      totalListings,
      totalBookings,
      platformRevenue,
      pendingVerificationsCount: pendingVerifications.length,
      openReportsCount: reports.filter((r) => r.status === 'open').length,
      openTicketsCount: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
    },
    users,
    listings,
    recentBookings,
    pendingVerifications,
    promoCodes,
    reports,
    tickets,
  });
});

exports.toggleUserSuspension = catchAsync(async (req, res, next) => {
  const target = await User.findById(req.params.userId);
  if (!target) return next(new AppError('User not found.', 404));
  if (String(target._id) === String(req.user._id)) {
    req.flash('error', 'You cannot suspend your own administrator account.');
    return res.redirect('/admin');
  }

  target.isSuspended = !target.isSuspended;
  await target.save();

  req.flash(
    'success',
    `${target.fullName} has been ${target.isSuspended ? 'suspended' : 'reinstated'}.`
  );
  return res.redirect('/admin#users');
});

exports.toggleListingActive = catchAsync(async (req, res, next) => {
  const listing = await Listing.findById(req.params.listingId);
  if (!listing) return next(new AppError('Listing not found.', 404));

  listing.isActive = !listing.isActive;
  await listing.save();

  await createNotification({
    recipientId: listing.host,
    type: 'system',
    title: listing.isActive ? 'Listing Re-activated' : 'Listing Paused by Moderation',
    message: `Your property "${listing.title}" is now ${listing.isActive ? 'active' : 'hidden from public search'}.`,
    link: `/listings/${listing._id}`,
  });

  req.flash('success', `"${listing.title}" is now ${listing.isActive ? 'active' : 'suspended'}.`);
  return res.redirect('/admin#listings');
});

exports.viewVerificationDocument = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.params.userId).select(
    '+hostVerification.documentUrl +hostVerification.documentPublicId'
  );
  if (!user || !user.hostVerification || !user.hostVerification.documentUrl) {
    return next(new AppError('Verification document not found.', 404));
  }

  if (isCloudinaryConfigured() && user.hostVerification.documentPublicId) {
    const signedUrl = cloudinary.url(user.hostVerification.documentPublicId, {
      type: 'authenticated',
      sign_url: true,
      secure: true,
      expires_at: Math.floor(Date.now() / 1000) + 120,
    });
    return res.redirect(signedUrl);
  }

  return res.redirect(user.hostVerification.documentUrl);
});

exports.reviewVerification = catchAsync(async (req, res, next) => {
  const { decision, rejectionReason } = req.body;
  const user = await User.findById(req.params.userId);
  if (!user) return next(new AppError('User not found.', 404));

  if (!['approved', 'rejected'].includes(decision)) {
    req.flash('error', 'Decision must be approved or rejected.');
    return res.redirect('/admin#verifications');
  }

  if (decision === 'rejected' && !String(rejectionReason || '').trim()) {
    req.flash('error', 'Please provide a rejection reason so the host can resubmit.');
    return res.redirect('/admin#verifications');
  }

  user.hostVerification.status = decision;
  user.hostVerification.reviewedAt = new Date();
  user.hostVerification.reviewedBy = req.user._id;
  user.hostVerification.rejectionReason =
    decision === 'rejected' ? String(rejectionReason).trim().slice(0, 500) : '';
  user.isVerifiedHost = decision === 'approved';
  await user.save();

  await createNotification({
    recipientId: user._id,
    type: 'account_verification',
    title: decision === 'approved' ? 'Host Verification Approved' : 'Host Verification Needs Attention',
    message:
      decision === 'approved'
        ? 'Congratulations! Your Kove Verified Host badge is now active.'
        : `Verification rejected: ${user.hostVerification.rejectionReason}`,
    link: '/verification',
  });

  queueTransactionalEmail({
    to: user.email,
    template: 'accountNotification',
    payload: {
      subject: decision === 'approved' ? 'Kove Host Verification Approved' : 'Kove Host Verification Update',
      heading: decision === 'approved' ? 'You are now a Kove Verified Host' : 'Verification resubmission needed',
      message:
        decision === 'approved'
          ? 'Your identity document was approved and your listings now carry the Verified Host badge.'
          : `Your submission could not be approved for the following reason: ${user.hostVerification.rejectionReason}`,
      ctaLabel: 'Open Verification Status',
    },
  });

  req.flash('success', `Host verification for ${user.fullName} marked as ${decision}.`);
  return res.redirect('/admin#verifications');
});

exports.createPromo = catchAsync(async (req, res) => {
  const existing = await PromoCode.findOne({ code: req.body.code.toUpperCase() });
  if (existing) {
    req.flash('error', `Promo code ${req.body.code.toUpperCase()} already exists.`);
    return res.redirect('/admin#promos');
  }

  await PromoCode.create({
    code: req.body.code.toUpperCase(),
    description: req.body.description || '',
    discountType: req.body.discountType,
    discountValue: Number(req.body.discountValue),
    minBookingAmount: Number(req.body.minBookingAmount || 0),
    maxDiscount:
      req.body.maxDiscount !== '' && req.body.maxDiscount !== null && req.body.maxDiscount !== undefined
        ? Number(req.body.maxDiscount)
        : null,
    expiresAt: new Date(req.body.expiresAt),
    usageLimit: Number(req.body.usageLimit || 100),
    perUserLimit: Number(req.body.perUserLimit || 1),
    isActive: true,
    createdBy: req.user._id,
  });

  req.flash('success', `Promo code ${req.body.code.toUpperCase()} created.`);
  return res.redirect('/admin#promos');
});

exports.togglePromo = catchAsync(async (req, res, next) => {
  const promo = await PromoCode.findById(req.params.promoId);
  if (!promo) return next(new AppError('Promo code not found.', 404));
  promo.isActive = !promo.isActive;
  await promo.save();
  req.flash('success', `Promo code ${promo.code} is now ${promo.isActive ? 'active' : 'inactive'}.`);
  return res.redirect('/admin#promos');
});

exports.deletePromo = catchAsync(async (req, res, next) => {
  const promo = await PromoCode.findByIdAndDelete(req.params.promoId);
  if (!promo) return next(new AppError('Promo code not found.', 404));
  req.flash('success', `Promo code ${promo.code} deleted.`);
  return res.redirect('/admin#promos');
});

exports.resolveReport = catchAsync(async (req, res, next) => {
  const report = await PropertyReport.findById(req.params.reportId);
  if (!report) return next(new AppError('Report not found.', 404));

  const status = ['reviewing', 'resolved', 'dismissed'].includes(req.body.status)
    ? req.body.status
    : 'resolved';

  report.status = status;
  report.resolutionNotes = String(req.body.resolutionNotes || '').trim().slice(0, 1000);
  report.reviewedBy = req.user._id;
  report.reviewedAt = new Date();
  await report.save();

  if (req.body.deactivateListing === 'true') {
    await Listing.findByIdAndUpdate(report.listing, { isActive: false });
  }

  req.flash('success', `Report updated to "${status}".`);
  return res.redirect('/admin#reports');
});

exports.respondTicket = catchAsync(async (req, res, next) => {
  const ticket = await SupportTicket.findById(req.params.ticketId);
  if (!ticket) return next(new AppError('Support ticket not found.', 404));

  const status = ['in_progress', 'resolved', 'closed'].includes(req.body.status)
    ? req.body.status
    : 'resolved';

  ticket.status = status;
  ticket.adminResponse = String(req.body.adminResponse || '').trim().slice(0, 2000);
  ticket.respondedBy = req.user._id;
  ticket.respondedAt = new Date();
  await ticket.save();

  await createNotification({
    recipientId: ticket.user,
    type: 'support_update',
    title: `Support Ticket Updated`,
    message: `Your ticket "${ticket.subject}" is now ${status.replace('_', ' ')}.`,
    link: `/support/${ticket._id}`,
  });

  req.flash('success', 'Support ticket response saved.');
  return res.redirect('/admin#support');
});

