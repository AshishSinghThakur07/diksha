// server/src/models/PaymentReceiptCounter.js
// Atomic Per-Institute, Per-Period Receipt Sequence Counter Model (Module 37).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const paymentReceiptCounterSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: true,
      immutable: true,
    },
    periodKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 12,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: false,
    collection: 'payment_receipt_counters',
  }
);

paymentReceiptCounterSchema.index(
  { instituteId: 1, periodKey: 1 },
  { unique: true, name: 'idx_payment_receipt_counter_unique' }
);

paymentReceiptCounterSchema.plugin(tenantScope);

const PaymentReceiptCounter = mongoose.model('PaymentReceiptCounter', paymentReceiptCounterSchema);

module.exports = PaymentReceiptCounter;
