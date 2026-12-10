const mongoose = require('mongoose');

const { Schema } = mongoose;

const emailLogSchema = new Schema(
  {
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
    to: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    template: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['queued', 'sent', 'failed', 'simulated'],
      default: 'queued',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: '' },
    messageId: { type: String, default: '' },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model('EmailLog', emailLogSchema);

