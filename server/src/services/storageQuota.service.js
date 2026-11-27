// server/src/services/storageQuota.service.js
// Concurrency-safe institute storage quota reservation, rollback, release, and usage tracking (Module 21).

const Institute = require('../models/Institute');
const File = require('../models/File');
const StorageQuota = require('../models/StorageQuota');
const AppError = require('../utils/AppError');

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
  const effectiveLimit = institute ? getEffectiveQuotaBytes(institute) : quotaDoc.quotaBytes;
  if (effectiveLimit !== quotaDoc.quotaBytes) {
    await StorageQuota.updateOne({ _id: quotaDoc._id }, { $set: { quotaBytes: effectiveLimit } }).byTenant(instituteId);
  }

  const categoryField = `categoryBytes.${category}`;
  const updated = await StorageQuota.findOneAndUpdate(
    {
      _id: quotaDoc._id,
      $expr: {
        $lte: [{ $add: ['$usedBytes', sizeBytes] }, '$quotaBytes'],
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
  const effectiveLimit = institute ? getEffectiveQuotaBytes(institute) : quotaDoc.quotaBytes;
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
        $lte: [{ $add: ['$usedBytes', bytes] }, '$quotaBytes'],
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

module.exports = {
  getEnvDefaultQuotaBytes,
  getEffectiveQuotaBytes,
  ensureQuotaRecord,
  reserveQuota,
  rollbackReservation,
  markQuotaSoftDeleted,
  releaseSoftDeletedQuota,
  restoreSoftDeletedQuota,
};
