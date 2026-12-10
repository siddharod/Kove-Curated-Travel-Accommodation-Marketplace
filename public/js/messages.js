document.addEventListener('DOMContentLoaded', () => {
  if (typeof io === 'undefined') return;
  const userIdMeta = document.querySelector('meta[name="current-user-id"]');
  const currentUserId = userIdMeta ? userIdMeta.getAttribute('content') : '';
  if (!currentUserId) return;

  const socket = io({ transports: ['websocket', 'polling'] });

  const notifBadge = document.getElementById('navNotificationBadge');
  const msgBadge = document.getElementById('navMessagesBadge');

  socket.on('notification:new', (payload) => {
    if (notifBadge && typeof payload.unreadCount === 'number') {
      notifBadge.textContent = payload.unreadCount;
      notifBadge.classList.toggle('d-none', payload.unreadCount <= 0);
    }
  });

  socket.on('conversation:updated', () => {
    if (msgBadge) {
      const current = Number(msgBadge.textContent || 0);
      msgBadge.textContent = current + 1;
      msgBadge.classList.remove('d-none');
    }
  });

  // Active Conversation Thread Page
  const chatThreadEl = document.getElementById('koveChatMessages');
  const chatForm = document.getElementById('koveChatForm');
  const chatInput = document.getElementById('koveChatInput');
  const peerStatusDot = document.getElementById('peerStatusDot');
  const peerStatusText = document.getElementById('peerStatusText');

  if (chatThreadEl && chatForm) {
    const conversationId = chatThreadEl.dataset.conversationId;
    const peerId = chatThreadEl.dataset.peerId;

    chatThreadEl.scrollTop = chatThreadEl.scrollHeight;

    socket.emit('conversation:join', { conversationId }, (ack) => {
      if (ack && ack.ok) {
        if (peerStatusDot) peerStatusDot.classList.toggle('online', Boolean(ack.peerOnline));
        if (peerStatusText) peerStatusText.textContent = ack.peerOnline ? 'Online' : 'Offline';
        socket.emit('message:read', { conversationId });
      }
    });

    socket.on('user:status', ({ userId, online }) => {
      if (peerId && String(userId) === String(peerId)) {
        if (peerStatusDot) peerStatusDot.classList.toggle('online', online);
        if (peerStatusText) peerStatusText.textContent = online ? 'Online' : 'Offline';
      }
    });

    socket.on('message:new', (msg) => {
      if (String(msg.conversation) !== String(conversationId)) return;
      if (document.getElementById(`msg-${msg._id}`)) return;

      const isMine = String(msg.sender._id) === String(currentUserId);
      const wrap = document.createElement('div');
      wrap.id = `msg-${msg._id}`;
      wrap.className = `kove-msg-bubble ${isMine ? 'kove-msg-mine' : 'kove-msg-theirs'}`;

      const textEl = document.createElement('div');
      textEl.textContent = msg.body;

      const metaEl = document.createElement('div');
      metaEl.className = 'mt-1 opacity-75';
      metaEl.style.fontSize = '0.7rem';
      metaEl.textContent = new Date(msg.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });

      wrap.appendChild(textEl);
      wrap.appendChild(metaEl);
      chatThreadEl.appendChild(wrap);
      chatThreadEl.scrollTop = chatThreadEl.scrollHeight;

      if (!isMine) {
        socket.emit('message:read', { conversationId });
      }
    });

    socket.on('message:read_receipt', ({ conversationId: cid, readerId }) => {
      if (String(cid) === String(conversationId) && String(readerId) !== String(currentUserId)) {
        const receiptBadge = document.getElementById('readReceiptStatus');
        if (receiptBadge) receiptBadge.textContent = 'Read';
      }
    });

    chatForm.addEventListener('submit', (event) => {
      if (!socket.connected) return; // Falls back to normal HTTP POST cleanly
      event.preventDefault();
      const body = chatInput.value.trim();
      if (!body) return;

      chatInput.disabled = true;
      socket.emit('message:send', { conversationId, body }, (ack) => {
        chatInput.disabled = false;
        if (ack && ack.ok) {
          chatInput.value = '';
          chatInput.focus();
        }
      });
    });
  }
});

