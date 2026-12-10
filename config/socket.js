const { Server } = require('socket.io');
const passport = require('passport');
const Conversation = require('../models/Conversation');
const Message = require('../models/Message');
const User = require('../models/User');
const { createNotification, setSocketIO } = require('../utils/notificationService');
const { queueTransactionalEmail } = require('../utils/emailService');

const onlineUsers = new Map(); // userId -> Set<socketId>

function isUserOnline(userId) {
  const set = onlineUsers.get(String(userId));
  return Boolean(set && set.size > 0);
}

function wrapExpressMiddleware(middleware) {
  return (socket, next) => middleware(socket.request, {}, next);
}

function configureSocket(httpServer, sessionMiddleware) {
  const io = new Server(httpServer, {
    cors: {
      origin: false,
    },
  });

  if (sessionMiddleware) {
    io.use(wrapExpressMiddleware(sessionMiddleware));
    io.use(wrapExpressMiddleware(passport.initialize()));
    io.use(wrapExpressMiddleware(passport.session()));
  }

  io.use(async (socket, next) => {
    try {
      const userId =
        (socket.request.user && socket.request.user._id) ||
        (socket.request.session &&
          socket.request.session.passport &&
          socket.request.session.passport.user);

      if (!userId) {
        return next(new Error('Authentication required for real-time connection.'));
      }

      const user = await User.findById(userId).select('fullName email roles isSuspended avatar');
      if (!user || user.isSuspended) {
        return next(new Error('Account unauthorized or suspended.'));
      }

      socket.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  });

  setSocketIO(io);

  io.on('connection', (socket) => {
    const userId = String(socket.user._id);
    socket.join(`user:${userId}`);

    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);
    io.emit('user:status', { userId, online: true });

    // Simple per-socket sliding window rate limit: max 25 messages per 30s
    const sendTimestamps = [];

    socket.on('conversation:join', async ({ conversationId }, ack) => {
      try {
        if (!conversationId) {
          if (ack) ack({ ok: false, error: 'Missing conversation ID.' });
          return;
        }
        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: socket.user._id,
        }).lean();

        if (!conv) {
          if (ack) ack({ ok: false, error: 'Access denied to conversation.' });
          return;
        }

        socket.join(`conv:${conversationId}`);
        const peerId = conv.participants.map(String).find((id) => id !== userId);
        if (ack) {
          ack({ ok: true, peerOnline: peerId ? isUserOnline(peerId) : false });
        }
      } catch (_err) {
        if (ack) ack({ ok: false, error: 'Unable to join conversation.' });
      }
    });

    socket.on('message:send', async ({ conversationId, body }, ack) => {
      try {
        const now = Date.now();
        while (sendTimestamps.length > 0 && now - sendTimestamps[0] > 30000) {
          sendTimestamps.shift();
        }
        if (sendTimestamps.length >= 25) {
          if (ack) ack({ ok: false, error: 'Sending too fast. Please wait a few seconds.' });
          return;
        }
        sendTimestamps.push(now);

        const text = String(body || '').trim();
        if (!text || text.length > 2000) {
          if (ack) ack({ ok: false, error: 'Message must be between 1 and 2000 characters.' });
          return;
        }

        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: socket.user._id,
        }).populate('participants', 'fullName email');

        if (!conv) {
          if (ack) ack({ ok: false, error: 'Conversation not found or unauthorized.' });
          return;
        }

        const msg = await Message.create({
          conversation: conv._id,
          sender: socket.user._id,
          body: text,
          readBy: [socket.user._id],
        });

        conv.lastMessagePreview = text.slice(0, 140);
        conv.lastMessageAt = new Date();
        for (const participant of conv.participants) {
          const pid = String(participant._id);
          if (pid !== userId) {
            const currentUnread = Number(conv.unreadCounts.get(pid) || 0);
            conv.unreadCounts.set(pid, currentUnread + 1);
          }
        }
        await conv.save();

        const populatedMsg = {
          _id: String(msg._id),
          conversation: String(conv._id),
          sender: {
            _id: userId,
            fullName: socket.user.fullName,
            avatar: socket.user.avatar,
          },
          body: msg.body,
          readBy: [userId],
          createdAt: msg.createdAt,
        };

        io.to(`conv:${conversationId}`).emit('message:new', populatedMsg);

        for (const participant of conv.participants) {
          const pid = String(participant._id);
          if (pid === userId) continue;

          io.to(`user:${pid}`).emit('conversation:updated', {
            conversationId: String(conv._id),
            preview: conv.lastMessagePreview,
            unreadForUser: Number(conv.unreadCounts.get(pid) || 0),
          });

          await createNotification({
            recipientId: pid,
            type: 'new_message',
            title: `Message from ${socket.user.fullName}`,
            message: conv.lastMessagePreview,
            link: `/messages/${conv._id}`,
          });

          if (!isUserOnline(pid) && participant.email) {
            queueTransactionalEmail({
              to: participant.email,
              template: 'newMessageNotification',
              payload: {
                recipientName: participant.fullName,
                senderName: socket.user.fullName,
                preview: conv.lastMessagePreview,
                conversationId: String(conv._id),
              },
            });
          }
        }

        if (ack) ack({ ok: true, message: populatedMsg });
      } catch (_err) {
        if (ack) ack({ ok: false, error: 'Failed to send message.' });
      }
    });

    socket.on('message:read', async ({ conversationId }) => {
      try {
        const conv = await Conversation.findOne({
          _id: conversationId,
          participants: socket.user._id,
        });
        if (!conv) return;

        await Message.updateMany(
          { conversation: conv._id, sender: { $ne: socket.user._id }, readBy: { $ne: socket.user._id } },
          { $addToSet: { readBy: socket.user._id } }
        );

        conv.unreadCounts.set(userId, 0);
        await conv.save();

        io.to(`conv:${conversationId}`).emit('message:read_receipt', {
          conversationId: String(conv._id),
          readerId: userId,
        });
      } catch (_err) {
        // Ignore non-fatal receipt errors
      }
    });

    socket.on('disconnect', () => {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(userId);
          io.emit('user:status', { userId, online: false });
        }
      }
    });
  });

  return io;
}

module.exports = { configureSocket, isUserOnline };

