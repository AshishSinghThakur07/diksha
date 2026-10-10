// server/src/models/PlanEntitlement.js
// One capability of a plan: a boolean feature flag or a numeric limit (null = unlimited).
// The key must exist in the catalog (subscription/catalog.js) and the value type must match the catalog entry.
// Platform-level collection (not tenant-owned).

const mongoose = require('mongoose');
const { catalogEntry, MAX_LIMIT } = require('../subscription/catalog');

const planEntitlementSchema = new mongoose.Schema(
  {
    planId: { type: mongoose.Schema.Types.ObjectId, ref: 'Plan', required: [true, 'Plan is required'], immutable: true },
    key: {
      type: String,
      required: [true, 'Entitlement key is required'],
      trim: true,
      validate: { validator: (v) => !!catalogEntry(v), message: (p) => `"${p.value}" is not a known entitlement.` },
    },
    type: { type: String, enum: ['boolean', 'number'], required: [true, 'Entitlement type is required'] },
    // boolean entitlement (no default: it must be stated)
    enabled: { type: Boolean },
    // numeric entitlement: whole number >= 0, or an EXPLICIT null for "unlimited".
    // No default on purpose: a limit that was merely forgotten must never turn into "unlimited".
    limit: { type: Number },
  },
  { timestamps: true, collection: 'plan_entitlements' }
);

// The type must match the catalog and exactly one value field must be meaningful.
planEntitlementSchema.pre('validate', function checkShape(next) {
  const entry = catalogEntry(this.key);
  if (!entry) return next(); // the key validator reports it
  if (this.type !== entry.type) {
    this.invalidate('type', `"${this.key}" is a ${entry.type} entitlement.`);
  } else if (entry.type === 'boolean') {
    if (typeof this.enabled !== 'boolean') this.invalidate('enabled', 'A boolean entitlement needs true or false.');
    if (this.limit !== undefined) this.invalidate('limit', 'A boolean entitlement has no limit.');
  } else {
    if (this.enabled !== undefined) this.invalidate('enabled', 'A numeric entitlement has no on/off value.');
    if (this.limit === undefined) {
      this.invalidate('limit', 'State a limit, or null for unlimited.');
    } else if (this.limit !== null && !(Number.isInteger(this.limit) && this.limit >= 0 && this.limit <= MAX_LIMIT)) {
      this.invalidate('limit', `A limit must be a whole number from 0 to ${MAX_LIMIT}, or null for unlimited.`);
    }
  }
  return next();
});

planEntitlementSchema.index({ planId: 1, key: 1 }, { unique: true, name: 'idx_plan_entitlement_unique' });

module.exports = mongoose.model('PlanEntitlement', planEntitlementSchema);
