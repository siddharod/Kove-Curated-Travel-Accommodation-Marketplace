const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const Listing = require('../models/Listing');
const Booking = require('../models/Booking');
const AppError = require('../utils/AppError');
const catchAsync = require('../utils/catchAsync');
const { isUserOnline } = require('../config/socket');
const { createNotification, getSocketIO } = require('../utils/notificationService');
const { queueTransactionalEmail } = require('../utils/emailService');
const { wantsJson } = require('../middleware/auth');

exports.inbox = catchAsync(async (req, res, next) => {
  const userId = String(req.user._id);
  const conversations = await Conversation.find({ participants: req.user._id })
    .sort({ lastMessageAt: -1 })
    .populate('participants', 'fullName avatar roles isVerifiedHost')
    .populate('listing', 'title city country images')
    .populate('booking', 'confirmationCode checkIn checkOut status')
    .lean();

  let activeConversation = null;
  let messages = [];
  let peer = null;

  if (req.params.conversationId) {
    activeConversation = conversations.find(
      (c) => String(c._id) === String(req.params.conversationId)
    );
    if (!activeConversation) {
      return next(new AppError('Conversation not found or you do not have access.', 404));
    }
  } else if (conversations.length > 0) {
    activeConversation = conversations[0];
  }

  if (activeConversation) {
    peer = (activeConversation.participants || []).find((p) => String(p._id) !== userId) || null;
    messages = await Message.find({ conversation: activeConversation._id })
      .sort({ createdAt: 1 })
      .populate('sender', 'fullName avatar')
      .lean();

    // Mark unread messages as read on view
    await Promise.all([
      Message.updateMany(
        {
          conversation: activeConversation._id,
          sender: { $ne: req.user._id },
          readBy: { $ne: req.user._id },
        },
        { $addToSet: { readBy: req.user._id } }
      ),
      Conversation.findByIdAndUpdate(activeConversation._id, {
        $set: { [`unreadCounts.${userId}`]: 0 },
      }),
    ]);
  }

  const enrichedConversations = conversations.map((c) => {
    const other = (c.participants || []).find((p) => String(p._id) !== userId) || null;
    const unread =
      c.unreadCounts && typeof c.unreadCounts[userId] === 'number' ? c.unreadCounts[userId] : 0;
    return {
      ...c,
      peer: other,
      peerOnline: other ? isUserOnline(other._id) : false,
      unreadCount: String(activeConversation && activeConversation._id) === String(c._id) ? 0 : unread,
    };
  });

  res.render('messages/index', {
    pageTitle: 'Messages',
    conversations: enrichedConversations,
    activeConversation,
    peer,
    peerOnline: peer ? isUserOnline(peer._id) : false,
    messages,
  });
});

exports.startConversation = catchAsync(async (req, res, next) => {
  const { listingId, bookingId, recipientId, initialMessage } = req.body;
  let targetUserId = recipientId;
  let listing = null;
  let booking = null;

  if (bookingId) {
    booking = await Booking.findById(bookingId);
    if (!booking) return next(new AppError('Booking not found.', 404));
    const uid = String(req.user._id);
    if (String(booking.guest) !== uid && String(booking.host) !== uid) {
      return next(new AppError('Unauthorized to start conversation on this booking.', 403));
    }
    targetUserId = String(booking.guest) === uid ? String(booking.host) : String(booking.guest);
    listing = await Listing.findById(booking.listing);
  } else if (listingId) {
    listing = await Listing.findById(listingId);
    if (!listing) return next(new AppError('Listing not found.', 404));
    targetUserId = String(listing.host);
  }

  if (!targetUserId) {
    return next(new AppError('Recipient is required to start a conversation.', 400));
  }

  if (String(targetUserId) === String(req.user._id)) {
    req.flash('error', 'You cannot start a conversation with yourself.');
    return res.redirect(listing ? `/listings/${listing._id}` : '/messages');
  }

  const participantPair = [String(req.user._id), String(targetUserId)].sort();
  let conversation = await Conversation.findOne({
    participants: { $all: participantPair, $size: 2 },
    ...(listing ? { listing: listing._id } : {}),
  });

  if (!conversation) {
    conversation = await Conversation.create({
      participants: participantPair,
      listing: listing ? listing._id : null,
      booking: booking ? booking._id : null,
      unreadCounts: new Map([
        [String(req.user._id), 0],
        [String(targetUserId), 0],
      ]),
    });
  }

  const trimmed = String(initialMessage || '').trim();
  if (trimmed) {
    await Message.create({
      conversation: conversation._id,
      sender: req.user._id,
      body: trimmed.slice(0, 2000),
      readBy: [req.user._id],
    });
    conversation.lastMessagePreview = trimmed.slice(0, 140);
    conversation.lastMessageAt = new Date();
    conversation.unreadCounts.set(
      String(targetUserId),
      Number(conversation.unreadCounts.get(String(targetUserId)) || 0) + 1
    );
    await conversation.save();

    await createNotification({
      recipientId: targetUserId,
      type: 'new_message',
      title: `New inquiry from ${req.user.fullName}`,
      message: conversation.lastMessagePreview,
      link: `/messages/${conversation._id}`,
    });
  }

  if (wantsJson(req)) {
    return res.status(201).json({ status: 'success', conversationId: conversation._id });
  }
  return res.redirect(`/messages/${conversation._id}`);
});

exports.sendMessageHttp = catchAsync(async (req, res, next) => {
  const conv = await Conversation.findOne({
    _id: req.params.conversationId,
    participants: req.user._id,
  }).populate('participants', 'fullName email');

  if (!conv) {
    return next(new AppError('Conversation not found or unauthorized.', 404));
  }

  const text = String(req.body.body || '').trim();
  if (!text || text.length > 2000) {
    if (wantsJson(req)) {
      return res.status(400).json({ status: 'fail', message: 'Message must be 1–2000 characters.' });
    }
    req.flash('error', 'Message cannot be empty or exceed 2000 characters.');
    return res.redirect(`/messages/${conv._id}`);
  }

  const userId = String(req.user._id);
  const msg = await Message.create({
    conversation: conv._id,
    sender: req.user._id,
    body: text,
    readBy: [req.user._id],
  });

  conv.lastMessagePreview = text.slice(0, 140);
  conv.lastMessageAt = new Date();
  for (const p of conv.participants) {
    const pid = String(p._id);
    if (pid !== userId) {
      conv.unreadCounts.set(pid, Number(conv.unreadCounts.get(pid) || 0) + 1);
    }
  }
  await conv.save();

  const io = getSocketIO();
  const payload = {
    _id: String(msg._id),
    conversation: String(conv._id),
    sender: {
      _id: userId,
      fullName: req.user.fullName,
      avatar: req.user.avatar,
    },
    body: msg.body,
    readBy: [userId],
    createdAt: msg.createdAt,
  };

  if (io) {
    io.to(`conv:${conv._id}`).emit('message:new', payload);
  }

  for (const p of conv.participants) {
    const pid = String(p._id);
    if (pid === userId) continue;
    await createNotification({
      recipientId: pid,
      type: 'new_message',
      title: `Message from ${req.user.fullName}`,
      message: conv.lastMessagePreview,
      link: `/messages/${conv._id}`,
    });
    if (!isUserOnline(pid) && p.email) {
      queueTransactionalEmail({
        to: p.email,
        template: 'newMessageNotification',
        payload: {
          recipientName: p.fullName,
          senderName: req.user.fullName,
          preview: conv.lastMessagePreview,
          conversationId: String(conv._id),
        },
      });
    }
  }

  if (wantsJson(req)) {
    return res.status(201).json({ status: 'success', message: payload });
  }
  return res.redirect(`/messages/${conv._id}`);
});

