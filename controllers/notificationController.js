const Notification = require('../models/Notification');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { wantsJson } = require('../middleware/auth');

exports.index = catchAsync(async (req, res) => {
  const notifications = await Notification.find({ recipient: req.user._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  res.render('dashboards/notifications', {
    pageTitle: 'Notifications',
    notifications,
  });
});

exports.markRead = catchAsync(async (req, res, next) => {
  const notif = await Notification.findOneAndUpdate(
    { _id: req.params.id, recipient: req.user._id },
    { $set: { isRead: true } },
    { new: true }
  );

  if (!notif) {
    return next(new AppError('Notification not found.', 404));
  }

  const unreadCount = await Notification.countDocuments({
    recipient: req.user._id,
    isRead: false,
  });

  if (wantsJson(req)) {
    return res.json({ status: 'success', unreadCount });
  }
  return res.redirect('/notifications');
});

exports.markAllRead = catchAsync(async (req, res) => {
  await Notification.updateMany(
    { recipient: req.user._id, isRead: false },
    { $set: { isRead: true } }
  );

  if (wantsJson(req)) {
    return res.json({ status: 'success', unreadCount: 0 });
  }
  req.flash('success', 'All notifications marked as read.');
  return res.redirect('/notifications');
});

exports.remove = catchAsync(async (req, res, next) => {
  const deleted = await Notification.findOneAndDelete({
    _id: req.params.id,
    recipient: req.user._id,
  });
  if (!deleted) {
    return next(new AppError('Notification not found.', 404));
  }
  if (wantsJson(req)) {
    return res.json({ status: 'success' });
  }
  req.flash('success', 'Notification deleted.');
  return res.redirect('/notifications');
});

