// server/src/models/SubscriptionEvent.js
// Subscription history / audit trail. Tenant-owned and APPEND-ONLY.
//
// Events are written ONLY by the lifecycle services (subscription/events.js → recordEvent). There is no endpoint that
// creates one and the model refuses updates and deletes, so history cannot be rewritten through the application.
// There are deliberately no payment events: payments belong to a later module.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');
const { SUBSCRIPTION_STATUS } = require('../subscription/constants');

const EVENT_TYPES = Object.freeze([
  'TRIAL_STARTED',
  'SUBSCRIPTION_ACTIVATED',
  'SUBSCRIPTION_RENEWED',
  'SUBSCRIPTION_PAUSED',
  'SUBSCRIPTION_PAST_DUE',
  'PLAN_CHANGE_REQUESTED',
  'PLAN_CHANGED',
  'CANCELLATION_REQUESTED',
  'CANCELLATION_REVOKED',
  'SUBSCRIPTION_CANCELLED',
  'SUBSCRIPTION_EXPIRED',
]);

const STATUS_VALUES = [...Object.values(SUBSCRIPTION_STATUS), null];

const subscriptionEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    // null only for a plan-change request from an institute that has no subscription at all
    subscriptionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subscription', default: null },
    type: { type: String, enum: EVENT_TYPES, required: [true, 'Event type is required'] },

    fromStatus: { type: String, enum: STATUS_VALUES, default: null },
    toStatus: { type: String, enum: STATUS_VALUES, default: null },
    fromPlanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },
    toPlanId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', default: null },

    actorType: { type: String, enum: ['user', 'system'], required: [true, 'Actor type is required'] },
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    actorRole: { type: String, default: null },

    reason: { type: String, trim: true, default: '', maxlength: [500, 'Reason cannot exceed 500 characters'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'subscription_events' }
);

subscriptionEventSchema.pre('validate', function checkActor(next) {
  if (this.actorType === 'user' && !this.actorId) this.invalidate('actorId', 'A user event needs the acting user.');
  if (this.actorType === 'system' && this.actorId) this.invalidate('actorId', 'A system event has no acting user.');
  return next();
});

subscriptionEventSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_subscription_event_institute_time' });
subscriptionEventSchema.index({ subscriptionId: 1, createdAt: -1 }, { name: 'idx_subscription_event_subscription_time' });

subscriptionEventSchema.plugin(tenantScope);
subscriptionEventSchema.plugin(appendOnly);

const SubscriptionEvent = mongoose.model('SubscriptionEvent', subscriptionEventSchema);

module.exports = SubscriptionEvent;
module.exports.EVENT_TYPES = EVENT_TYPES;
