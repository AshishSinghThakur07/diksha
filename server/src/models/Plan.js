// server/src/models/Plan.js
// A SaaS plan = a commercial offering (FREE, STARTER, PROFESSIONAL, ENTERPRISE …).
//
// A plan DEFINES what is available (via plan_entitlements). It does not know which institutes use it, and it
// is not a subscription, a payment or an invoice. Platform-level collection: not tenant-owned.
//
// Plans are never deleted. Price/currency/interval are immutable once a subscription references the plan
// (enforced in the plan service); `code` is an immutable identifier.

const mongoose = require('mongoose');
const { auditFields } = require('../utils/schema/baseSchema');
const { isValidCurrency } = require('../config/localization');
const { isValidMinor } = require('../subscription/money');
const {
  PLAN_STATUS,
  BILLING_INTERVAL,
  PLAN_CODE_REGEX,
  MAX_TRIAL_DAYS,
} = require('../subscription/constants');

const planSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Plan name is required'],
      trim: true,
      minlength: [2, 'Plan name must be at least 2 characters'],
      maxlength: [100, 'Plan name cannot exceed 100 characters'],
    },
    code: {
      type: String,
      required: [true, 'Plan code is required'],
      trim: true,
      uppercase: true,
      immutable: true,
      validate: {
        validator: (v) => PLAN_CODE_REGEX.test(v),
        message: (props) => `"${props.value}" is not a valid plan code. Use 2–32 characters: A–Z, 0–9 and underscore, starting with a letter.`,
      },
    },
    description: { type: String, trim: true, default: '', maxlength: [500, 'Description cannot exceed 500 characters'] },

    // New plans are drafts: they must be activated explicitly before they can be offered.
    status: { type: String, enum: Object.values(PLAN_STATUS), default: PLAN_STATUS.INACTIVE },

    // Billing interval is METADATA here: nothing in this module collects payments.
    billingInterval: { type: String, enum: Object.values(BILLING_INTERVAL), default: BILLING_INTERVAL.MONTHLY },

    // Integer minor units (99900 = ₹999.00). null = custom pricing / contact sales. Never a float.
    priceMinor: {
      type: Number,
      default: null,
      validate: {
        validator: (v) => v === null || isValidMinor(v),
        message: 'Price must be a whole number of minor units (e.g. paise), 0 or more.',
      },
    },
    currency: {
      type: String,
      required: [true, 'Currency is required'],
      trim: true,
      uppercase: true,
      validate: {
        validator: isValidCurrency,
        message: (props) => `"${props.value}" is not a valid ISO-4217 currency code.`,
      },
    },

    trialDays: {
      type: Number,
      default: 0,
      validate: {
        validator: (v) => Number.isInteger(v) && v >= 0 && v <= MAX_TRIAL_DAYS,
        message: `Trial length must be a whole number of days between 0 and ${MAX_TRIAL_DAYS}.`,
      },
    },

    // Display order in plan comparisons (ascending)
    sortOrder: {
      type: Number,
      default: 100,
      validate: { validator: (v) => Number.isInteger(v) && v >= 0 && v <= 1000, message: 'Sort order must be a whole number from 0 to 1000.' },
    },

    createdBy: auditFields.createdBy,
    updatedBy: auditFields.updatedBy,
  },
  { timestamps: true, collection: 'plans' }
);

planSchema.index({ code: 1 }, { unique: true, name: 'idx_plan_code_unique' });
planSchema.index({ status: 1, sortOrder: 1 }, { name: 'idx_plan_status_sort' });

const Plan = mongoose.model('Plan', planSchema);

module.exports = Plan;
