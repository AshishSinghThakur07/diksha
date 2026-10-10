// server/src/models/Subscription.js
// Which plan an institute is on, and where it is in the subscription lifecycle. Tenant-owned.
//
//   • A subscription is NOT a plan (it only references one), not a payment and not an invoice.
//   • An institute has MANY historical subscriptions but at most ONE effective one
//     (trialing | active | past_due | paused) — enforced by a partial unique index, so even concurrent requests cannot
//     create two.
//   • `status` only changes through the lifecycle actions in services/subscription.service.js.
//   • instituteId is immutable; every query must declare its tenant (tenantScope).

const mongoose = require('mongoose');
const { auditFields } = require('../utils/schema/baseSchema');
const tenantScope = require('../utils/schema/tenantScope');
const { SUBSCRIPTION_STATUS, EFFECTIVE_STATUSES } = require('../subscription/constants');

const subscriptionSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: [true, 'Plan is required'] },

    status: { type: String, enum: Object.values(SUBSCRIPTION_STATUS), required: [true, 'Status is required'] },

    startedAt: { type: Date, required: [true, 'Start date is required'] },

    // Trial window (kept as history after the trial converts)
    trialStart: { type: Date, default: null },
    trialEnd: { type: Date, default: null },

    // Billing period. currentPeriodEnd null = open-ended (e.g. a free plan).
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },

    // Cancellation: the period continues, the subscription ends when it does.
    cancelAtPeriodEnd: { type: Boolean, default: false },
    cancelledAt: { type: Date, default: null }, // when the cancellation was requested / happened

    pausedAt: { type: Date, default: null },
    pastDueSince: { type: Date, default: null }, // start of the grace window
    endedAt: { type: Date, default: null },       // when it reached cancelled / expired

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  { timestamps: true, collection: 'subscriptions' }
);

// Data integrity that does not depend on the caller being careful.
subscriptionSchema.pre('validate', function checkInvariants(next) {
  const s = this.status;
  if (s === SUBSCRIPTION_STATUS.TRIALING) {
    if (!this.trialStart || !this.trialEnd) this.invalidate('trialEnd', 'A trial needs a start and an end.');
  }
  if (this.trialStart && this.trialEnd && this.trialEnd <= this.trialStart) this.invalidate('trialEnd', 'The trial must end after it starts.');
  if (this.currentPeriodStart && this.currentPeriodEnd && this.currentPeriodEnd <= this.currentPeriodStart) {
    this.invalidate('currentPeriodEnd', 'The billing period must end after it starts.');
  }
  if ((s === SUBSCRIPTION_STATUS.CANCELLED || s === SUBSCRIPTION_STATUS.EXPIRED) && !this.endedAt) this.invalidate('endedAt', 'An ended subscription needs an end date.');
  if (s === SUBSCRIPTION_STATUS.PAUSED && !this.pausedAt) this.invalidate('pausedAt', 'A paused subscription needs a pause date.');
  if (this.cancelAtPeriodEnd && !this.cancelledAt) this.invalidate('cancelledAt', 'A scheduled cancellation needs the date it was requested.');
  return next();
});

// ── Indexes ───────────────────────────────────────────────────────────────────
// At most ONE effective subscription per institute. History (cancelled / expired) is unrestricted.
subscriptionSchema.index(
  { instituteId: 1 },
  { unique: true, partialFilterExpression: { status: { $in: [...EFFECTIVE_STATUSES] } }, name: 'idx_subscription_one_effective' }
);
subscriptionSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_subscription_institute_history' });
subscriptionSchema.index({ status: 1, trialEnd: 1 }, { name: 'idx_subscription_status_trial_end' });
subscriptionSchema.index({ status: 1, currentPeriodEnd: 1 }, { name: 'idx_subscription_status_period_end' });
subscriptionSchema.index({ planId: 1 }, { name: 'idx_subscription_plan' });

subscriptionSchema.plugin(tenantScope);

module.exports = mongoose.model('Subscription', subscriptionSchema);
