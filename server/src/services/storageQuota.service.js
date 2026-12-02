// server/src/services/storageQuota.service.js
// Concurrency-safe institute storage quota reservation, rollback, release, and usage tracking (Module 21).

const mongoose = require('mongoose');
const Institute = require('../models/Institute');
const File = require('../models/File');
const StorageQuota = require('../models/StorageQuota');
const { FILE_CATEGORIES } = File;
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES } = require('../authorization/roles');
const AppError = require('../utils/AppError');
const { loadSubscriptionContext } = require('../subscription/gating');

const MB = 1024 * 1024;

const getEnvDefaultQuotaBytes = () => {
  const rawMb = Number(process.env.INSTITUTE_STORAGE_QUOTA_MB);
  if (Number.isFinite(rawMb) && rawMb > 0) {
    return Math.round(rawMb * MB);
  }
  return StorageQuota.DEFAULT_QUOTA_MB * MB;
};

const getEffectiveQuotaBytes = (institute) => {
  const configured = institute?.settings?.storageQuotaBytes;
  if (configured !== null && configured !== undefined && Number.isFinite(Number(configured))) {
    return Math.max(0, Number(configured));
  }
  return getEnvDefaultQuotaBytes();
};

const getPlanQuotaBytes = async (instituteId, institute) => {
  const localLimit = getEffectiveQuotaBytes(institute || await Institute.findById(instituteId).select('settings.storageQuotaBytes').lean());
  const context = await loadSubscriptionContext(instituteId);
  const planLimit = context.plan ? context.entitlements['storage.max'].limit : null;
  return planLimit === null ? localLimit : Math.min(localLimit, planLimit * MB);
};

const ensureQuotaRecord = async (instituteId, instituteDoc = null) => {
  const existing = await StorageQuota.findOne({}).byTenant(instituteId);
  if (existing) return existing;

  const institute = instituteDoc || (await Institute.findById(instituteId).select('settings.storageQuotaBytes').lean());
  const quotaBytes = getEffectiveQuotaBytes(institute);

  try {
    return await StorageQuota.create({
      instituteId,
      quotaBytes,
    });
  } catch (err) {
    if (err && err.code === 11000) {
      const raced = await StorageQuota.findOne({}).byTenant(instituteId);
      if (raced) return raced;
    }
    throw err;
  }
};

/**
 * Atomically reserves `sizeBytes` against the institute's remaining storage quota.
 * Uses single-document linearizable `$expr` comparison so concurrent uploads cannot exceed `quotaBytes`.
 */
const reserveQuota = async ({ instituteId, category, sizeBytes, institute = null }) => {
  const quotaDoc = await ensureQuotaRecord(instituteId, institute);
  const effectiveLimit = await getPlanQuotaBytes(instituteId, institute);
  if (effectiveLimit !== quotaDoc.quotaBytes) {
    await StorageQuota.updateOne({ _id: quotaDoc._id }, { $set: { quotaBytes: effectiveLimit } }).byTenant(instituteId);
  }

  const categoryField = `categoryBytes.${category}`;
  const updated = await StorageQuota.findOneAndUpdate(
    {
      _id: quotaDoc._id,
      $expr: {
        $lte: [{ $add: ['$usedBytes', sizeBytes] }, effectiveLimit],
      },
    },
    {
      $inc: {
        usedBytes: sizeBytes,
        activeFileCount: 1,
        [categoryField]: sizeBytes,
      },
    },
    { new: true }
  ).byTenant(instituteId);

  if (!updated) {
    const snapshot = await StorageQuota.findOne({ _id: quotaDoc._id }).byTenant(instituteId).lean();
    const limit = snapshot?.quotaBytes ?? effectiveLimit;
    const used = snapshot?.usedBytes ?? quotaDoc.usedBytes;
    const remaining = Math.max(0, limit - used);
    throw new AppError(
      403,
      `Institute storage quota exceeded (${(used / MB).toFixed(2)} MB used of ${(limit / MB).toFixed(2)} MB limit, ${(remaining / MB).toFixed(2)} MB remaining).`,
      { code: 'STORAGE_QUOTA_EXCEEDED' }
    );
  }

  return updated;
};

/**
 * Compensating rollback if provider upload or File creation fails after quota reservation.
 */
const rollbackReservation = async ({ instituteId, category, sizeBytes }) => {
  if (!sizeBytes || sizeBytes <= 0) return null;
  const categoryField = `categoryBytes.${category}`;
  return StorageQuota.findOneAndUpdate(
    {
      usedBytes: { $gte: sizeBytes },
      activeFileCount: { $gte: 1 },
      [categoryField]: { $gte: sizeBytes },
    },
    {
      $inc: {
        usedBytes: -sizeBytes,
        activeFileCount: -1,
        [categoryField]: -sizeBytes,
      },
    },
    { new: true }
  ).byTenant(instituteId);
};

/**
 * Transitions a counted file into soft_deleted bucket safely without releasing quota prematurely
 * (retained in softDeletedBytes until permanent purge, or configured cleanup).
 */
const markQuotaSoftDeleted = async ({ instituteId, file }) => {
  const bytes = Number(file.quotaReservedBytes || file.sizeBytes || 0);
  if (!file.quotaCounted || bytes <= 0) return null;

  const claimed = await File.findOneAndUpdate(
    { _id: file._id, quotaCounted: true },
    { $set: { quotaCounted: false } }
  ).byTenant(instituteId);
  if (!claimed) return null;

  const categoryField = `categoryBytes.${file.category}`;
  return StorageQuota.findOneAndUpdate(
    {
      usedBytes: { $gte: bytes },
      activeFileCount: { $gte: 1 },
      [categoryField]: { $gte: bytes },
    },
    {
      $inc: {
        usedBytes: -bytes,
        activeFileCount: -1,
        [categoryField]: -bytes,
        softDeletedBytes: bytes,
        softDeletedFileCount: 1,
      },
    },
    { new: true }
  ).byTenant(instituteId);
};

const releaseSoftDeletedQuota = async ({ instituteId, sizeBytes }) => {
  const bytes = Number(sizeBytes || 0);
  if (bytes <= 0) return null;
  return StorageQuota.findOneAndUpdate(
    {
      softDeletedBytes: { $gte: bytes },
      softDeletedFileCount: { $gte: 1 },
    },
    {
      $inc: {
        softDeletedBytes: -bytes,
        softDeletedFileCount: -1,
      },
    },
    { new: true }
  ).byTenant(instituteId);
};

/**
 * Restores a soft-deleted file's bytes back into `usedBytes` only if the institute's
 * storage quota permits re-activating it.
 */
const restoreSoftDeletedQuota = async ({ instituteId, file, institute = null }) => {
  const bytes = Number(file.quotaReservedBytes || file.sizeBytes || 0);
  if (bytes <= 0) return null;

  const quotaDoc = await ensureQuotaRecord(instituteId, institute);
  const effectiveLimit = await getPlanQuotaBytes(instituteId, institute);
  if (effectiveLimit !== quotaDoc.quotaBytes) {
    await StorageQuota.updateOne({ _id: quotaDoc._id }, { $set: { quotaBytes: effectiveLimit } }).byTenant(instituteId);
  }

  const categoryField = `categoryBytes.${file.category}`;
  const updated = await StorageQuota.findOneAndUpdate(
    {
      _id: quotaDoc._id,
      softDeletedBytes: { $gte: bytes },
      softDeletedFileCount: { $gte: 1 },
      $expr: {
        $lte: [{ $add: ['$usedBytes', bytes] }, effectiveLimit],
      },
    },
    {
      $inc: {
        softDeletedBytes: -bytes,
        softDeletedFileCount: -1,
        usedBytes: bytes,
        activeFileCount: 1,
        [categoryField]: bytes,
      },
    },
    { new: true }
  ).byTenant(instituteId);

  if (!updated) {
    throw new AppError(403, 'Cannot restore file because the institute storage quota would be exceeded.', {
      code: 'STORAGE_QUOTA_EXCEEDED',
    });
  }
  return updated;
};

const getStorageUsage = async ({ access, institute = null }) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required to inspect storage usage.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  if (!roleHasPermission(access.role, PERMISSIONS.FILE_VIEW_USAGE)) {
    throw AppError.forbidden('Your role does not have permission to view storage quota analytics.');
  }
  if (access.role === ROLES.BRANCH_ADMIN && (!access.branchGrants || access.branchGrants.size === 0)) {
    throw AppError.forbidden('You must be assigned to at least one branch to view storage usage.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  const instituteId = access.instituteId;
  const instDoc =
    institute ||
    (await Institute.findById(instituteId).select('settings.storageQuotaBytes settings.fileMaxUploadBytes').lean());
  const quotaDoc = await ensureQuotaRecord(instituteId, instDoc);
  const effectiveQuota = await getPlanQuotaBytes(instituteId, instDoc);
  if (effectiveQuota !== quotaDoc.quotaBytes) {
    quotaDoc.quotaBytes = effectiveQuota;
    await StorageQuota.updateOne({ _id: quotaDoc._id }, { $set: { quotaBytes: effectiveQuota } }).byTenant(instituteId);
  }

  const usedBytes = Number(quotaDoc.usedBytes || 0);
  const quotaBytes = Number(quotaDoc.quotaBytes || 0);
  const remainingBytes = Math.max(0, quotaBytes - usedBytes);
  const usagePercentage = quotaBytes > 0 ? Math.min(100, Number(((usedBytes / quotaBytes) * 100).toFixed(2))) : 100;

  const categoryMap = {};
  const categoryBreakdown = FILE_CATEGORIES.map((category) => {
    const catBytes = Number(quotaDoc.categoryBytes?.[category] || 0);
    categoryMap[category] = catBytes;
    return {
      category,
      usedBytes: catBytes,
      sharePercentage: usedBytes > 0 ? Number(((catBytes / usedBytes) * 100).toFixed(2)) : 0,
    };
  });

  let branchBreakdown = null;
  if (access.role === ROLES.BRANCH_ADMIN) {
    const grantObjIds = [...access.branchGrants.keys()]
      .filter((id) => mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    branchBreakdown = grantObjIds.length
      ? await File.aggregate([
          { $match: { status: { $in: ['active', 'pending'] }, branchId: { $in: grantObjIds } } },
          {
            $group: {
              _id: '$branchId',
              usedBytes: { $sum: '$sizeBytes' },
              fileCount: { $sum: 1 },
            },
          },
        ]).option({ tenantId: instituteId })
      : [];
  }

  return {
    instituteId: String(instituteId),
    quotaBytes,
    usedBytes,
    remainingBytes,
    usagePercentage,
    isNearLimit: usagePercentage >= 85,
    isAtLimit: remainingBytes === 0,
    activeFileCount: Number(quotaDoc.activeFileCount || 0),
    softDeletedBytes: Number(quotaDoc.softDeletedBytes || 0),
    softDeletedFileCount: Number(quotaDoc.softDeletedFileCount || 0),
    categoryBytes: categoryMap,
    categoryBreakdown,
    branchBreakdown,
    lastReconciledAt: quotaDoc.lastReconciledAt || null,
  };
};

const reconcileQuotaFromFiles = async ({ access, institute = null }) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required to reconcile quota.');
  }
  if (!roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE) || access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Only institute or branch managers can reconcile storage quotas.');
  }

  const instituteId = access.instituteId;
  const rows = await File.aggregate([
    { $match: { status: { $in: ['active', 'pending', 'soft_deleted', 'delete_failed'] } } },
    {
      $group: {
        _id: { status: '$status', category: '$category' },
        bytes: { $sum: '$sizeBytes' },
        count: { $sum: 1 },
      },
    },
  ]).option({ tenantId: instituteId });

  let usedBytes = 0;
  let activeFileCount = 0;
  let softDeletedBytes = 0;
  let softDeletedFileCount = 0;
  const categoryBytes = {};
  for (const c of FILE_CATEGORIES) categoryBytes[c] = 0;

  for (const row of rows) {
    const status = row._id.status;
    const category = row._id.category;
    if (status === 'active' || status === 'pending') {
      usedBytes += row.bytes;
      activeFileCount += row.count;
      if (category in categoryBytes) categoryBytes[category] += row.bytes;
    } else if (status === 'soft_deleted' || status === 'delete_failed') {
      softDeletedBytes += row.bytes;
      softDeletedFileCount += row.count;
    }
  }

  const quotaDoc = await ensureQuotaRecord(instituteId, institute);
  const effectiveQuota = await getPlanQuotaBytes(instituteId, institute);
  const now = new Date();
  await StorageQuota.updateOne(
    { _id: quotaDoc._id },
    {
      $set: {
        quotaBytes: effectiveQuota,
        usedBytes,
        activeFileCount,
        softDeletedBytes,
        softDeletedFileCount,
        categoryBytes,
        lastReconciledAt: now,
      },
    }
  ).byTenant(instituteId);

  return getStorageUsage({ access, institute });
};

module.exports = {
  getEnvDefaultQuotaBytes,
  getEffectiveQuotaBytes,
  ensureQuotaRecord,
  reserveQuota,
  rollbackReservation,
  markQuotaSoftDeleted,
  releaseSoftDeletedQuota,
  restoreSoftDeletedQuota,
  getStorageUsage,
  reconcileQuotaFromFiles,
};
