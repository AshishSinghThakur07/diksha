// server/src/models/PushSubscription.js
// Web Push Subscription registration schema (Module 25).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const pushSubscriptionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    endpoint: {
      type: String,
      required: [true, 'Push subscription endpoint is required'],
      trim: true,
    },
    keys: {
      p256dh: {
        type: String,
        required: [true, 'p256dh key is required'],
        trim: true,
      },
      auth: {
        type: String,
        required: [true, 'auth key is required'],
        trim: true,
      },
    },
    userAgent: {
      type: String,
      default: '',
      trim: true,
    },
    lastUsedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    collection: 'push_subscriptions',
  }
);

pushSubscriptionSchema.index({ instituteId: 1, userId: 1, endpoint: 1 }, { unique: true, name: 'idx_push_sub_unique' });
pushSubscriptionSchema.index({ instituteId: 1, userId: 1 }, { name: 'idx_push_sub_user' });

pushSubscriptionSchema.plugin(tenantScope);

const PushSubscription = mongoose.model('PushSubscription', pushSubscriptionSchema);

module.exports = PushSubscription;
