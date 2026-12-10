const nodemailer = require('nodemailer');
const config = require('../config/env');
const EmailLog = require('../models/EmailLog');

let cachedTransporter = null;

function isEmailProviderConfigured() {
  return Boolean(config.email.host && config.email.user && config.email.pass);
}

function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  if (isEmailProviderConfigured()) {
    cachedTransporter = nodemailer.createTransport({
      host: config.email.host,
      port: config.email.port,
      secure: config.email.secure,
      auth: {
        user: config.email.user,
        pass: config.email.pass,
      },
    });
  } else {
    // Non-blocking JSON stream transport when SMTP credentials are absent in dev/test
    cachedTransporter = nodemailer.createTransport({
      jsonTransport: true,
    });
  }
  return cachedTransporter;
}

function wrapEmailLayout({ heading, preheader, bodyHtml, ctaLabel, ctaUrl }) {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#FAFAF8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#18181B;">
  <span style="display:none;max-height:0;overflow:hidden;">${preheader || heading}</span>
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table width="100%" style="max-width:600px;background:#FFFFFF;border:1px solid #E4E4E0;border-radius:16px;overflow:hidden;">
        <tr>
          <td style="padding:24px 32px;background:#18181B;color:#FAFAF8;">
            <strong style="font-size:20px;letter-spacing:-0.03em;">kove</strong>
            <span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#D94E34;margin-left:4px;"></span>
          </td>
        </tr>
        <tr>
          <td style="padding:32px;">
            <h1 style="margin:0 0 16px;font-size:22px;color:#18181B;">${heading}</h1>
            <div style="font-size:15px;line-height:1.65;color:#52525B;">${bodyHtml}</div>
            ${
              ctaLabel && ctaUrl
                ? `<p style="margin:28px 0 8px;"><a href="${ctaUrl}" style="display:inline-block;padding:12px 24px;background:#D94E34;color:#FFFFFF;text-decoration:none;font-weight:600;border-radius:8px;">${ctaLabel}</a></p>`
                : ''
            }
          </td>
        </tr>
        <tr>
          <td style="padding:18px 32px;background:#F3F2EE;font-size:12px;color:#71717A;">
            Kove Travel Marketplace · Curated stays, effortlessly booked.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function buildTemplate(templateName, payload = {}) {
  const baseUrl = config.appUrl;
  switch (templateName) {
    case 'emailVerification':
      return {
        subject: 'Verify your Kove email address',
        html: wrapEmailLayout({
          heading: 'Confirm your email address',
          preheader: 'Complete your Kove account verification.',
          bodyHtml: `<p>Hi ${payload.fullName || 'Traveler'},</p><p>Please verify your email address to unlock full account security on Kove.</p>`,
          ctaLabel: 'Verify Email',
          ctaUrl: payload.verifyUrl || `${baseUrl}/login`,
        }),
      };
    case 'passwordReset':
      return {
        subject: 'Reset your Kove password',
        html: wrapEmailLayout({
          heading: 'Password reset request',
          preheader: 'Reset your Kove password within 1 hour.',
          bodyHtml: `<p>Hi ${payload.fullName || 'Traveler'},</p><p>We received a request to reset your Kove password. This link expires in 60 minutes. If you didn't request this, you can safely ignore this email.</p>`,
          ctaLabel: 'Reset Password',
          ctaUrl: payload.resetUrl || `${baseUrl}/login`,
        }),
      };
    case 'bookingConfirmation':
      return {
        subject: `Booking Confirmed · ${payload.confirmationCode}`,
        html: wrapEmailLayout({
          heading: 'Your stay is confirmed',
          preheader: `Reservation ${payload.confirmationCode} at ${payload.listingTitle}`,
          bodyHtml: `<p>Hi ${payload.guestName},</p><p>Your reservation at <strong>${payload.listingTitle}</strong> (${payload.city}) is confirmed.</p><ul><li><strong>Confirmation:</strong> ${payload.confirmationCode}</li><li><strong>Dates:</strong> ${payload.checkIn} → ${payload.checkOut} (${payload.nights} nights)</li><li><strong>Total:</strong> $${payload.totalAmount} USD</li></ul>`,
          ctaLabel: 'View Reservation Receipt',
          ctaUrl: `${baseUrl}/bookings/${payload.bookingId}`,
        }),
      };
    case 'newHostReservation':
      return {
        subject: `New Reservation ${payload.confirmationCode} · ${payload.listingTitle}`,
        html: wrapEmailLayout({
          heading: 'You have a new guest reservation',
          preheader: `${payload.guestName} booked ${payload.listingTitle}`,
          bodyHtml: `<p>Hi ${payload.hostName},</p><p><strong>${payload.guestName}</strong> booked <strong>${payload.listingTitle}</strong> for ${payload.checkIn} → ${payload.checkOut}.</p><p><strong>Total:</strong> $${payload.totalAmount} USD · <strong>Code:</strong> ${payload.confirmationCode}</p>`,
          ctaLabel: 'Open Host Dashboard',
          ctaUrl: `${baseUrl}/dashboard/host`,
        }),
      };
    case 'bookingCancellation':
      return {
        subject: `Reservation Cancelled · ${payload.confirmationCode}`,
        html: wrapEmailLayout({
          heading: 'Reservation cancelled',
          preheader: `Booking ${payload.confirmationCode} has been cancelled.`,
          bodyHtml: `<p>Hi ${payload.recipientName},</p><p>Reservation <strong>${payload.confirmationCode}</strong> for <strong>${payload.listingTitle}</strong> (${payload.checkIn} → ${payload.checkOut}) has been cancelled by ${payload.cancelledBy}.</p><p><strong>Refund Eligibility (${payload.refundPercent}%):</strong> $${payload.eligibleAmount} USD (${payload.executionNote}).</p>`,
          ctaLabel: 'View Details',
          ctaUrl: `${baseUrl}/bookings/${payload.bookingId}`,
        }),
      };
    case 'upcomingReminder':
      return {
        subject: `Upcoming Trip Reminder · ${payload.listingTitle}`,
        html: wrapEmailLayout({
          heading: 'Your trip is coming up soon',
          preheader: `Check-in at ${payload.listingTitle} on ${payload.checkIn}`,
          bodyHtml: `<p>Hi ${payload.guestName},</p><p>Reminder: Your stay at <strong>${payload.listingTitle}</strong> begins on <strong>${payload.checkIn}</strong>. Open your receipt to review check-in instructions and exact address.</p>`,
          ctaLabel: 'View Check-in Details',
          ctaUrl: `${baseUrl}/bookings/${payload.bookingId}`,
        }),
      };
    case 'newMessageNotification':
      return {
        subject: `New message from ${payload.senderName}`,
        html: wrapEmailLayout({
          heading: `New message from ${payload.senderName}`,
          preheader: payload.preview,
          bodyHtml: `<p>Hi ${payload.recipientName},</p><p><strong>${payload.senderName}</strong> sent you a message on Kove:</p><blockquote style="border-left:3px solid #D94E34;padding-left:12px;color:#18181B;">${payload.preview}</blockquote>`,
          ctaLabel: 'Reply in Messages',
          ctaUrl: `${baseUrl}/messages/${payload.conversationId}`,
        }),
      };
    default:
      return {
        subject: payload.subject || 'Kove Account Notification',
        html: wrapEmailLayout({
          heading: payload.heading || 'Account Update',
          preheader: payload.message || '',
          bodyHtml: `<p>${payload.message || ''}</p>`,
          ctaLabel: payload.ctaLabel || 'Open Kove',
          ctaUrl: payload.ctaUrl || baseUrl,
        }),
      };
  }
}

async function sendTransactionalEmail({ to, template, payload = {}, idempotencyKey = null, maxRetries = 2 }) {
  if (!to) return null;

  if (idempotencyKey) {
    const existing = await EmailLog.findOne({ idempotencyKey }).lean();
    if (existing) {
      return existing;
    }
  }

  const { subject, html } = buildTemplate(template, payload);
  const logEntry = await EmailLog.create({
    idempotencyKey: idempotencyKey || undefined,
    to,
    subject,
    template,
    status: 'queued',
    attempts: 0,
  });

  const transporter = getTransporter();
  const configured = isEmailProviderConfigured();

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      logEntry.attempts = attempt;
      const info = await transporter.sendMail({
        from: config.email.from,
        to,
        subject,
        html,
      });
      logEntry.status = configured ? 'sent' : 'simulated';
      logEntry.messageId = info && info.messageId ? info.messageId : '';
      logEntry.lastError = '';
      await logEntry.save();
      return logEntry;
    } catch (err) {
      logEntry.lastError = err.message || 'SMTP send failed';
      logEntry.status = 'failed';
      await logEntry.save();
      if (attempt <= maxRetries) {
        await new Promise((r) => setTimeout(r, attempt * 250));
      }
    }
  }
  return logEntry;
}

function queueTransactionalEmail(options) {
  setImmediate(() => {
    sendTransactionalEmail(options).catch((err) => {
      if (!config.isTest) {
        console.error('Async email worker error:', err.message);
      }
    });
  });
}

module.exports = {
  isEmailProviderConfigured,
  buildTemplate,
  sendTransactionalEmail,
  queueTransactionalEmail,
};

