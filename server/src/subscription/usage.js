// server/src/subscription/usage.js
// USAGE: how much of a resource an institute currently consumes.
//
// Usage is never stored (a counter would drift from reality); a METER counts the real documents when asked.
// A meter is a function  (instituteId) => Promise<number>  registered under a name that the entitlement catalog refers to
// (catalog entry `meter: 'branches'`). Future modules register their own meters (or replace the interim ones below) —
// they do not change the gating code.
//
//   registerMeter('batches', (instituteId) => Batch.countDocuments({ ... }).byTenant(instituteId));
//
// Interim meters: tutors / admins count `User` documents (the only data that exists for them today). They will be replaced by the tutor
// module with `registerMeter(name, fn, { replace: true })`. The STUDENT meter is real since Module 09: it counts student RECORDS.

const Branch = require('../models/Branch');
const User = require('../models/User');
const Student = require('../models/Student');
const Batch = require('../models/Batch');
const StorageQuota = require('../models/StorageQuota');
const AppError = require('../utils/AppError');
const { ENTITLEMENT_CATALOG, ENTITLEMENT_KEYS } = require('./catalog');
const { resolveInstituteEntitlements, loadPlanEntitlementRows } = require('./entitlements');

const METERS = new Map();

/** Statuses that still occupy a seat. Archived / inactive accounts do not count against the plan. */
const OCCUPYING_USER_STATUSES = ['active', 'pending', 'suspended'];

const registerMeter = (name, fn, { replace = false } = {}) => {
  if (typeof name !== 'string' || !name) throw new TypeError('A meter needs a name');
  if (typeof fn !== 'function') throw new TypeError('A meter must be a function (instituteId) => Promise<number>');
  if (METERS.has(name) && !replace) throw new Error(`Meter "${name}" is already registered (pass { replace: true } to override it)`);
  METERS.set(name, fn);
};

const hasMeter = (name) => METERS.has(name);

// Counted from existing models. The tenant is always the explicit instituteId argument.
registerMeter('branches', (instituteId) => Branch.countDocuments({ status: { $ne: 'archived' } }).byTenant(instituteId));
// Students: real records in an ENROLLED status (active, inactive, suspended) that are not archived. Completed and withdrawn students no longer
// occupy a seat; login accounts of role "student" are not counted (a student record is not an account). Reinstating a student takes a seat again.
registerMeter('students', (instituteId) => Student.countDocuments({ status: { $in: Student.OCCUPYING_STATUSES }, archivedAt: null }).byTenant(instituteId));
registerMeter('tutors', (instituteId) => User.countDocuments({ instituteId, role: 'teacher', status: { $in: OCCUPYING_USER_STATUSES } }));
registerMeter('admins', (instituteId) => User.countDocuments({ instituteId, role: { $in: ['owner', 'admin'] }, status: { $in: OCCUPYING_USER_STATUSES } }));
registerMeter('batches', (instituteId) => Batch.countDocuments({ archivedAt: null }).byTenant(instituteId));
registerMeter('storage', async (instituteId) => {
  const quota = await StorageQuota.findOne({}).byTenant(instituteId).lean();
  return Math.ceil((quota?.usedBytes || 0) / (1024 * 1024));
});

/** Current usage for a meter name, or null when no such meter exists. */
const getUsage = async (instituteId, meterName) => {
  const meter = METERS.get(meterName);
  if (!meter) return null;
  const value = await meter(instituteId);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
};

/** Current usage for a numeric entitlement key (e.g. 'students.max'), or null when it is not metered. */
const getUsageForEntitlement = async (instituteId, key) => {
  const entry = ENTITLEMENT_CATALOG[key];
  if (!entry || entry.type !== 'number' || !entry.meter) return null;
  return getUsage(instituteId, entry.meter);
};

/** Usage of every metered numeric entitlement, in parallel: { 'branches.max': 3, 'storage.max': null, … }. */
const getUsageSnapshot = async (instituteId) => {
  const keys = ENTITLEMENT_KEYS.filter((k) => ENTITLEMENT_CATALOG[k].type === 'number');
  if (Branch.db.inTransaction) {
    const snapshot = {};
    for (const key of keys) snapshot[key] = await getUsageForEntitlement(instituteId, key);
    return snapshot;
  }
  const values = await Promise.all(keys.map((k) => getUsageForEntitlement(instituteId, k)));
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
};

/**
 * A plan change must not leave the institute over a limit it already exceeds.
 * Refuses (409 USAGE_EXCEEDS_NEW_PLAN, listing every limit that would be exceeded) unless forced by a platform admin;
 * existing data is never deleted — only NEW creations stay blocked until usage drops.
 */
const assertUsageFitsPlan = async (instituteId, targetPlan, { force = false } = {}) => {
  if (force) return;
  const resolved = await resolveInstituteEntitlements(instituteId, await loadPlanEntitlementRows(targetPlan._id));
  const usage = await getUsageSnapshot(instituteId);
  const conflicts = [];
  for (const [key, used] of Object.entries(usage)) {
    const value = resolved[key];
    if (used !== null && value.limit !== null && used > value.limit) {
      conflicts.push({ key, label: ENTITLEMENT_CATALOG[key].label, limit: value.limit, used });
    }
  }
  if (conflicts.length > 0) {
    throw AppError.conflict('Current usage is above what the new plan allows. Reduce usage first, or have a platform administrator force the change.', {
      code: 'USAGE_EXCEEDS_NEW_PLAN',
      details: { conflicts },
    });
  }
};

module.exports = { registerMeter, hasMeter, getUsage, getUsageForEntitlement, getUsageSnapshot, assertUsageFitsPlan, OCCUPYING_USER_STATUSES };
