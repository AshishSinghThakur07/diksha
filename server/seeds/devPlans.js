// server/seeds/devPlans.js
// DEVELOPMENT-ONLY plan definitions (Free / Starter / Professional / Enterprise — the tiers named in
// docs/product/payment-strategy.md).
//
// !! These are PLACEHOLDERS so the UI and tests have something to show. The prices and limits below are NOT real
// !! commercial decisions and must never be treated as production pricing. Real plans are created by a platform
// !! admin through the plan-management API. NEVER run the seed against a production database.
//
// Idempotent: running it again updates the placeholder plans in place (matched by code).

const Plan = require('../src/models/Plan');
const { parseEntitlementInput, replacePlanEntitlements } = require('../src/subscription/entitlements');

const NONE = false;

const DEV_PLANS = [
  {
    code: 'FREE', name: 'Free', sortOrder: 10, status: 'active',
    description: 'Dev placeholder — limited features for very small centres.',
    billingInterval: 'monthly', priceMinor: 0, currency: 'INR', trialDays: 0,
    entitlements: {
      'branches.max': 1, 'students.max': 50, 'tutors.max': 5, 'admins.max': 2, 'storage.max': 512,
      'batches.max': null, 'white_label.enabled': true,
      'online_classes.enabled': NONE, 'advanced_reports.enabled': NONE, 'ai_assistant.enabled': NONE,
    },
  },
  {
    code: 'STARTER', name: 'Starter', sortOrder: 20, status: 'active',
    description: 'Dev placeholder — basic features for small centres. (Placeholder price.)',
    billingInterval: 'monthly', priceMinor: 99900, currency: 'INR', trialDays: 14,
    entitlements: {
      'branches.max': 3, 'students.max': 300, 'tutors.max': 25, 'admins.max': 5, 'storage.max': 5120,
      'batches.max': null, 'white_label.enabled': true,
      'online_classes.enabled': true, 'advanced_reports.enabled': NONE, 'ai_assistant.enabled': NONE,
    },
  },
  {
    code: 'PROFESSIONAL', name: 'Professional', sortOrder: 30, status: 'active',
    description: 'Dev placeholder — advanced features and higher limits. (Placeholder price.)',
    billingInterval: 'monthly', priceMinor: 299900, currency: 'INR', trialDays: 14,
    entitlements: {
      'branches.max': 10, 'students.max': 2000, 'tutors.max': 100, 'admins.max': 20, 'storage.max': 51200,
      'batches.max': null, 'white_label.enabled': true,
      'online_classes.enabled': true, 'advanced_reports.enabled': true, 'ai_assistant.enabled': NONE,
    },
  },
  {
    code: 'ENTERPRISE', name: 'Enterprise', sortOrder: 40, status: 'active',
    description: 'Dev placeholder — custom limits and support. Custom pricing (no list price).',
    billingInterval: 'yearly', priceMinor: null, currency: 'INR', trialDays: 0,
    entitlements: {
      'branches.max': null, 'students.max': null, 'tutors.max': null, 'admins.max': null, 'storage.max': null,
      'batches.max': null, 'white_label.enabled': true,
      'online_classes.enabled': true, 'advanced_reports.enabled': true, 'ai_assistant.enabled': true,
    },
  },
];

/** @returns {Promise<Record<string, import('mongoose').Document>>} plans by code */
const seedDevPlans = async () => {
  const byCode = {};
  for (const { entitlements, code, ...fields } of DEV_PLANS) {
    // `code` comes from the filter on insert (it is immutable, so it is never in $set)
    await Plan.updateOne({ code }, { $set: fields }, { upsert: true, runValidators: true });
    const plan = await Plan.findOne({ code });
    await replacePlanEntitlements(plan._id, parseEntitlementInput(entitlements));
    byCode[code] = plan;
  }
  return byCode;
};

module.exports = { DEV_PLANS, seedDevPlans };
