const Notification = require('../models/Notification');

let ioInstance = null;

function setSocketIO(io) {
  ioInstance = io;
}

function getSocketIO() {
  return ioInstance;
}

async function createNotification({ recipientId, type = 'system', title, message, link = '/', metadata = {} }) {
  if (!recipientId) return null;

  const doc = await Notification.create({
    recipient: recipientId,
    type,
    title,
    message,
    link,
    metadata,
  });

  if (ioInstance) {
    const unreadCount = await Notification.countDocuments({
      recipient: recipientId,
      isRead: false,
    });
    ioInstance.to(`user:${String(recipientId)}`).emit('notification:new', {
      notification: doc.toObject(),
      unreadCount,
    });
  }

  return doc;
}

module.exports = {
  setSocketIO,
  getSocketIO,
  createNotification,
};

