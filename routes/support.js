const express = require('express');
const supportController = require('../controllers/supportController');
const { requireAuth } = require('../middleware/auth');
const { writeLimiter } = require('../middleware/rateLimiter');
const { uploadSupportAttachments } = require('../middleware/upload');
const { verifyCsrfToken } = require('../middleware/csrf');
const { supportTicketSchema, validateBody } = require('../middleware/validate');

const router = express.Router();

router.get('/', requireAuth, supportController.index);
router.post(
  '/',
  requireAuth,
  writeLimiter,
  uploadSupportAttachments,
  verifyCsrfToken,
  validateBody(supportTicketSchema, '/support'),
  supportController.create
);
router.get('/:id', requireAuth, supportController.show);

module.exports = router;

