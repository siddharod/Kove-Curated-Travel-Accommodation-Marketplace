const express = require('express');
const messageController = require('../controllers/messageController');
const { requireAuth } = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimiter');
const { verifyCsrfToken } = require('../middleware/csrf');

const router = express.Router();

router.get('/', requireAuth, messageController.inbox);
router.post('/start', requireAuth, verifyCsrfToken, messageController.startConversation);
router.get('/:conversationId', requireAuth, messageController.inbox);
router.post('/:conversationId/send', requireAuth, writeLimiter, verifyCsrfToken, messageController.sendMessageHttp);

module.exports = router;

