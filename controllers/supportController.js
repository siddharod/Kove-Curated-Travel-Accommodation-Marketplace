const SupportTicket = require('../models/SupportTicket');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const cloudinaryService = require('../utils/cloudinaryService');

exports.index = catchAsync(async (req, res) => {
  const tickets = await SupportTicket.find({ user: req.user._id })
    .sort({ createdAt: -1 })
    .lean();

  res.render('support/index', {
    pageTitle: 'Support Centre',
    tickets,
  });
});

exports.create = catchAsync(async (req, res) => {
  let attachments = [];
  if (req.files && req.files.length > 0) {
    try {
      attachments = await cloudinaryService.uploadMultipleImages(req.files, 'kove_support');
    } catch (err) {
      req.flash('error', err.message || 'Attachment upload failed.');
      return res.redirect('/support');
    }
  }

  const ticket = await SupportTicket.create({
    user: req.user._id,
    category: req.body.category,
    subject: req.body.subject,
    description: req.body.description,
    attachments,
  });

  req.flash('success', `Support ticket #${String(ticket._id).slice(-6).toUpperCase()} submitted.`);
  return res.redirect('/support');
});

exports.show = catchAsync(async (req, res, next) => {
  const ticket = await SupportTicket.findById(req.params.id)
    .populate('user', 'fullName email')
    .populate('respondedBy', 'fullName')
    .lean();

  if (!ticket) {
    return next(new AppError('Support ticket not found.', 404));
  }

  if (String(ticket.user._id) !== String(req.user._id) && !req.user.isAdmin()) {
    return next(new AppError('You do not have permission to view this ticket.', 403));
  }

  res.render('support/show', {
    pageTitle: `Ticket · ${ticket.subject}`,
    ticket,
  });
});

