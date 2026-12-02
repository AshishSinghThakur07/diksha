// server/src/subscription/entitlements.js
// Plan entitlements: validation of what a platform admin submits, replacement of a plan's set, and the pure
// resolution from stored rows to "the value of every catalog key".
//
// Missing keys resolve to false or zero. Existing plans keep their previous uncapped batch and
// unmetered plan-storage behavior until those limits are configured. A null limit means unlimited.

const PlanEntitlement = require('../models/PlanEntitlement');
const AppError = require('../utils/AppError');
const { ENTITLEMENT_CATALOG, ENTITLEMENT_KEYS, MAX_LIMIT, catalogEntry } = require('./catalog');

/**
 * Stored rows → resolved value for EVERY catalog key.
 * @param {Array<{key:string,type:string,enabled?:boolean,limit?:number|null}>} rows
 * @returns {Record<string, {type:'boolean',enabled:boolean} | {type:'number',limit:number|null}>}
 */
const resolveFromRows = (rows = [], { existingPlan = false } = {}) => {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const out = {};
  for (const key of ENTITLEMENT_KEYS) {
    const entry = ENTITLEMENT_CATALOG[key];
    const row = byKey.get(key);
    if (entry.type === 'boolean') {
      out[key] = { type: 'boolean', enabled: !!row && row.enabled === true };
    } else if ((row && row.limit === null) || (!row && existingPlan && entry.defaultLimit === null)) {
      out[key] = { type: 'number', limit: null }; // explicit unlimited
    } else {
      out[key] = { type: 'number', limit: row && Number.isInteger(row.limit) && row.limit >= 0 ? row.limit : 0 };
    }
  }
  return out;
};

/** Resolved map → ordered array with catalog metadata, for API responses and the plan-comparison UI. */
const toEntitlementList = (resolved) =>
  ENTITLEMENT_KEYS.map((key) => {
    const entry = ENTITLEMENT_CATALOG[key];
    const value = resolved[key];
    return {
      key,
      label: entry.label,
      type: entry.type,
      unit: entry.unit || null,
      ...(entry.type === 'boolean' ? { enabled: value.enabled } : { limit: value.limit, unlimited: value.limit === null }),
    };
  });

/**
 * Validate the wire format  { "branches.max": 5, "students.max": null, "ai_assistant.enabled": true }
 * and turn it into rows. Unknown keys, wrong value types and out-of-range limits are rejected per key.
 * @returns {Array<{key,type,enabled?,limit?}>}
 */
const parseEntitlementInput = (input) => {
  // null-prototype: a key like "__proto__" must be recorded as an error, not swallowed by the prototype setter
  const errors = Object.create(null);
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw AppError.badRequest('Entitlements must be an object of key → value.', { code: 'VALIDATION_ERROR', errors: { entitlements: 'Must be an object.' } });
  }
  const rows = [];
  for (const [key, value] of Object.entries(input)) {
    const entry = catalogEntry(key);
    if (!entry) {
      errors[key] = 'This is not a known entitlement.';
    } else if (entry.type === 'boolean') {
      if (typeof value === 'boolean') rows.push({ key, type: 'boolean', enabled: value });
      else errors[key] = 'Use true or false.';
    } else if (value === null) {
      rows.push({ key, type: 'number', limit: null });
    } else if (Number.isInteger(value) && value >= 0 && value <= MAX_LIMIT) {
      rows.push({ key, type: 'number', limit: value });
    } else {
      errors[key] = `Use a whole number from 0 to ${MAX_LIMIT}, or null for unlimited.`;
    }
  }
  if (Object.keys(errors).length > 0) {
    throw AppError.badRequest('Validation failed. Please check the highlighted fields.', { code: 'VALIDATION_ERROR', errors: { ...errors } });
  }
  return rows;
};

/** Load a plan's stored rows. */
const loadPlanEntitlementRows = (planId) => PlanEntitlement.find({ planId }).lean();

async function resolveInstituteEntitlements(instituteId, rows) {
  const { rows: overrides } = await PlanEntitlement.db.pool.query(
    'SELECT key, value FROM institute_entitlement_overrides WHERE institute_id = $1', [String(instituteId)]);
  return applyOverrides(rows, overrides);
}

function applyOverrides(rows, overrides) {
  const entitlements = resolveFromRows(rows, { existingPlan: true });
  for (const { key, value } of overrides) {
    if (!Object.hasOwn(entitlements, key)) continue;
    entitlements[key] = entitlements[key].type === 'boolean'
      ? { type: 'boolean', enabled: value === true }
      : { type: 'number', limit: value };
  }
  return entitlements;
}

/** Rows for many plans in ONE query → Map<planIdString, rows[]>. */
const loadRowsForPlans = async (planIds) => {
  if (planIds.length === 0) return new Map();
  const rows = await PlanEntitlement.find({ planId: { $in: planIds } }).lean();
  const map = new Map();
  for (const r of rows) {
    const k = String(r.planId);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(r);
  }
  return map;
};

/**
 * Replace a plan's whole entitlement set with `rows` (keys not listed are removed → resolve to false/0).
 * Upserts first and deletes stale keys afterwards, so there is no moment with an empty set.
 */
const replacePlanEntitlements = async (planId, rows) => {
  const keep = rows.map((r) => r.key);
  if (rows.length > 0) {
    await PlanEntitlement.bulkWrite(
      rows.map((r) => ({
        updateOne: {
          filter: { planId, key: r.key },
          update: {
            $set: { type: r.type, ...(r.type === 'boolean' ? { enabled: r.enabled } : { limit: r.limit }) },
            $unset: r.type === 'boolean' ? { limit: '' } : { enabled: '' },
          },
          upsert: true,
        },
      })),
      { ordered: true }
    );
  }
  await PlanEntitlement.deleteMany({ planId, key: { $nin: keep } });
};

module.exports = {
  resolveFromRows,
  resolveInstituteEntitlements,
  applyOverrides,
  toEntitlementList,
  parseEntitlementInput,
  loadPlanEntitlementRows,
  loadRowsForPlans,
  replacePlanEntitlements,
};
