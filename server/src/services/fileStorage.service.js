// server/src/services/fileStorage.service.js
// Centralized tenant-scoped File Management & Storage service orchestrating validation, quotas & Cloudinary/DB persistence (Module 21).

const Branch = require('../models/Branch');
const File = require('../models/File');
const AppError = require('../utils/AppError');
const cloudinaryService = require('./cloudinaryStorage.service');
const storageQuotaService = require('./storageQuota.service');
const fileAccessService = require('./fileAccess.service');
const {
  validateMetadataAgainstPolicy,
  validateUploadCandidate,
  getSupportedCategoriesSummary,
  CATEGORY_POLICIES,
  MIME_CATALOG,
} = require('../storage/filePolicy');

const DEFAULT_TICKET_TTL_MINUTES = 15;

const requireInstituteScope = (access) => {
  if (!access?.instituteId) {
    throw AppError.badRequest('An active institute scope is required for file operations.', {
      code: 'INSTITUTE_SCOPE_REQUIRED',
    });
  }
  return access.instituteId;
};

const validateBranchOwnership = async ({ instituteId, branchId }) => {
  if (!branchId) return null;
  const branch = await Branch.findOne({ _id: branchId }).byTenant(instituteId).select('_id').lean();
  if (!branch) {
    throw AppError.notFound('Target branch not found in your institute.');
  }
  return branch._id;
};

const resolveResourceScope = ({ resourceTypeRef, resourceId }) => {
  if (resourceTypeRef && resourceTypeRef !== 'None' && resourceId) {
    return `${resourceTypeRef.toLowerCase()}-${resourceId}`;
  }
  return resourceTypeRef && resourceTypeRef !== 'None' ? resourceTypeRef.toLowerCase() : 'shared';
};

const getUploadMetadata = () => ({
  categories: getSupportedCategoriesSummary(),
  cloudinaryConfigured: cloudinaryService.isCloudinaryConfigured(),
});

/**
 * Proxied multipart upload: validates magic bytes -> checks deduplication -> reserves quota ->
 * uploads to Cloudinary (or private MongoDB binary adapter if Cloudinary env is unconfigured) -> saves File doc.
 */
const uploadFileDirect = async ({ access, institute, userId, metadata, file }) => {
  const instituteId = requireInstituteScope(access);
  await fileAccessService.assertCanUploadFile({ access, institute, metadata });
  if (metadata?.resourceId && (!metadata.resourceTypeRef || metadata.resourceTypeRef === 'None')) {
    throw AppError.badRequest('resourceTypeRef is required when resourceId is specified.', {
      code: 'INVALID_RESOURCE_REFERENCE',
    });
  }

  if (metadata?.clientRequestId) {
    const duplicate = await File.findOne({
      uploadedBy: userId,
      clientRequestId: metadata.clientRequestId,
      status: { $in: ['active', 'pending'] },
    }).byTenant(instituteId);
    if (duplicate) {
      return { file: duplicate.toSafeJSON(), deduplicated: true };
    }
  }

  const branchId = await validateBranchOwnership({ instituteId, branchId: metadata?.branchId });

  const validated = validateUploadCandidate({
    buffer: file?.buffer,
    originalName: file?.originalname,
    mimeType: file?.mimetype,
    sizeBytes: file?.size,
    category: metadata.category,
    instituteMaxBytes: institute?.settings?.fileMaxUploadBytes,
  });

  const accessLevel = metadata.accessLevel || validated.policy.defaultAccessLevel;
  if (accessLevel === 'public_branding' && metadata.category !== 'institute_branding') {
    throw AppError.badRequest('Public delivery URLs are allowed exclusively for institute_branding assets.', {
      code: 'PUBLIC_ACCESS_FORBIDDEN',
    });
  }

  const deliveryType = accessLevel === 'public_branding' ? 'upload' : 'authenticated';
  const resourceScope = resolveResourceScope({
    resourceTypeRef: metadata.resourceTypeRef,
    resourceId: metadata.resourceId,
  });

  await storageQuotaService.reserveQuota({
    instituteId,
    category: metadata.category,
    sizeBytes: validated.sizeBytes,
    institute,
  });

  let providerResult = null;
  let storedProvider = 'mongodb';

  try {
    if (cloudinaryService.isCloudinaryConfigured()) {
      providerResult = await cloudinaryService.uploadBufferToCloudinary({
        buffer: file.buffer,
        instituteId,
        category: metadata.category,
        resourceScope,
        originalName: validated.safeName,
        mimeType: validated.normalizedMime,
        deliveryType,
      });
      storedProvider = 'cloudinary';
    } else {
      const folder = cloudinaryService.buildCloudinaryFolder({
        instituteId,
        category: metadata.category,
        resourceScope,
      });
      const shortId = cloudinaryService.buildCloudinaryPublicId({ originalName: validated.safeName });
      providerResult = {
        publicId: `${folder}/${shortId}`,
        resourceType: validated.mimeEntry.resourceType,
        format: validated.extension.replace('.', ''),
        version: null,
        secureUrl: null,
        bytes: validated.sizeBytes,
        deliveryType: 'private_db',
      };
    }

    const folder = cloudinaryService.buildCloudinaryFolder({
      instituteId,
      category: metadata.category,
      resourceScope,
    });

    const created = await File.create({
      instituteId,
      branchId,
      uploadedBy: userId,
      originalName: validated.safeName,
      storedName: validated.storedName,
      extension: validated.extension.replace('.', ''),
      mimeType: validated.normalizedMime,
      sizeBytes: validated.sizeBytes,
      checksumSha256: validated.checksumSha256,
      category: metadata.category,
      storageProvider: storedProvider,
      folder,
      publicId: providerResult.publicId,
      resourceType: providerResult.resourceType,
      deliveryType: storedProvider === 'cloudinary' ? deliveryType : 'private_db',
      format: providerResult.format,
      version: providerResult.version ? String(providerResult.version) : null,
      secureUrl: providerResult.secureUrl,
      binaryData: storedProvider === 'mongodb' ? file.buffer : null,
      resourceTypeRef: metadata.resourceTypeRef || 'None',
      resourceId: metadata.resourceId || null,
      ownerType: metadata.ownerType || 'user',
      ownerId: metadata.ownerId || userId,
      accessLevel,
      description: metadata.description || '',
      status: 'active',
      quotaReservedBytes: validated.sizeBytes,
      quotaCounted: true,
      clientRequestId: metadata.clientRequestId || null,
    });

    return { file: created.toSafeJSON(), deduplicated: false };
  } catch (err) {
    if (storedProvider === 'cloudinary' && providerResult?.publicId) {
      try {
        await cloudinaryService.deleteAssetFromCloudinary({
          publicId: providerResult.publicId,
          resourceType: providerResult.resourceType,
          deliveryType,
        });
      } catch {
        // Best-effort provider rollback; orphan cleanup / monitoring tracks residuals cleanly
      }
    }
    try {
      await storageQuotaService.rollbackReservation({
        instituteId,
        category: metadata.category,
        sizeBytes: validated.sizeBytes,
      });
    } catch {
      // Preserve primary failure error while avoiding masking original root cause
    }
    if (err && err.code === 11000 && metadata?.clientRequestId) {
      const raced = await File.findOne({
        uploadedBy: userId,
        clientRequestId: metadata.clientRequestId,
        status: { $in: ['active', 'pending'] },
      }).byTenant(instituteId);
      if (raced) {
        return { file: raced.toSafeJSON(), deduplicated: true };
      }
    }
    throw err;
  }
};

/**
 * Generates short-lived direct Cloudinary upload signature + pending File ticket with pre-reserved quota.
 */
const createSignedUploadTicket = async ({ access, institute, userId, payload }) => {
  const instituteId = requireInstituteScope(access);
  await fileAccessService.assertCanUploadFile({ access, institute, metadata: payload });

  if (!cloudinaryService.isCloudinaryConfigured()) {
    throw new AppError(
      503,
      'Direct signed cloud uploads require Cloudinary configuration; use standard /api/files/upload instead.',
      { code: 'STORAGE_PROVIDER_UNCONFIGURED' }
    );
  }

  if (payload?.resourceId && (!payload.resourceTypeRef || payload.resourceTypeRef === 'None')) {
    throw AppError.badRequest('resourceTypeRef is required when resourceId is specified.', {
      code: 'INVALID_RESOURCE_REFERENCE',
    });
  }

  const branchId = await validateBranchOwnership({ instituteId, branchId: payload.branchId });

  const validated = validateMetadataAgainstPolicy({
    originalName: payload.originalName,
    mimeType: payload.mimeType,
    sizeBytes: payload.sizeBytes,
    category: payload.category,
    instituteMaxBytes: institute?.settings?.fileMaxUploadBytes,
  });

  const accessLevel = payload.accessLevel || validated.policy.defaultAccessLevel;
  if (accessLevel === 'public_branding' && payload.category !== 'institute_branding') {
    throw AppError.badRequest('Public delivery URLs are allowed exclusively for institute_branding assets.', {
      code: 'PUBLIC_ACCESS_FORBIDDEN',
    });
  }

  const deliveryType = accessLevel === 'public_branding' ? 'upload' : 'authenticated';
  const resourceScope = resolveResourceScope({
    resourceTypeRef: payload.resourceTypeRef,
    resourceId: payload.resourceId,
  });

  const signed = cloudinaryService.generateSignedUploadParams({
    instituteId,
    category: payload.category,
    resourceScope,
    originalName: validated.safeName,
    resourceType: validated.mimeEntry.resourceType,
    deliveryType,
    ttlSeconds: DEFAULT_TICKET_TTL_MINUTES * 60,
  });

  await storageQuotaService.reserveQuota({
    instituteId,
    category: payload.category,
    sizeBytes: validated.sizeBytes,
    institute,
  });

  try {
    const expiresAt = new Date(signed.expiresAt);
    const pendingFile = await File.create({
      instituteId,
      branchId,
      uploadedBy: userId,
      originalName: validated.safeName,
      storedName: `${validated.baseName}${validated.extension}`,
      extension: validated.extension.replace('.', ''),
      mimeType: validated.normalizedMime,
      sizeBytes: validated.sizeBytes,
      category: payload.category,
      storageProvider: 'cloudinary',
      folder: signed.folder,
      publicId: signed.fullPublicId,
      resourceType: signed.resourceType,
      deliveryType,
      format: validated.extension.replace('.', ''),
      resourceTypeRef: payload.resourceTypeRef || 'None',
      resourceId: payload.resourceId || null,
      ownerType: payload.ownerType || 'user',
      ownerId: payload.ownerId || userId,
      accessLevel,
      description: payload.description || '',
      status: 'pending',
      quotaReservedBytes: validated.sizeBytes,
      quotaCounted: true,
      uploadTicketExpiresAt: expiresAt,
      clientRequestId: payload.clientRequestId || null,
    });

    return {
      fileId: pendingFile._id,
      expiresAt: signed.expiresAt,
      uploadParams: signed,
    };
  } catch (err) {
    await storageQuotaService.rollbackReservation({
      instituteId,
      category: payload.category,
      sizeBytes: validated.sizeBytes,
    });
    throw err;
  }
};

/**
 * Completes a pending direct Cloudinary upload, strictly verifying ownership, expiry,
 * server-issued publicId, and size ceiling (preventing forged publicId/quota-bypass attacks).
 */
const completeSignedUpload = async ({ access, userId, payload }) => {
  const instituteId = requireInstituteScope(access);

  const pending = await File.findOne({ _id: payload.fileId, uploadedBy: userId }).byTenant(instituteId);
  if (!pending) {
    throw AppError.notFound('Pending upload ticket not found.');
  }
  if (pending.status === 'active') {
    return { file: pending.toSafeJSON(), alreadyCompleted: true };
  }
  if (pending.status !== 'pending') {
    throw AppError.badRequest(`Upload ticket is in "${pending.status}" state and cannot be completed.`, {
      code: 'INVALID_UPLOAD_STATE',
    });
  }

  const releaseAndVoidTicket = async () => {
    if (pending.quotaCounted && pending.quotaReservedBytes > 0) {
      await storageQuotaService.rollbackReservation({
        instituteId,
        category: pending.category,
        sizeBytes: pending.quotaReservedBytes,
      });
    }
    pending.quotaCounted = false;
    pending.status = 'deleted';
    await pending.save();
  };

  if (pending.uploadTicketExpiresAt && pending.uploadTicketExpiresAt.getTime() < Date.now()) {
    await releaseAndVoidTicket();
    throw new AppError(410, 'Signed upload ticket has expired. Please start a fresh upload.', {
      code: 'UPLOAD_TICKET_EXPIRED',
    });
  }

  if (payload.publicId && payload.publicId !== pending.publicId) {
    throw AppError.forbidden('Provided asset publicId does not match the signed server upload ticket.', {
      code: 'INVALID_UPLOAD_TICKET',
    });
  }

  const policy = CATEGORY_POLICIES[pending.category];
  if (payload.bytes !== undefined) {
    const reported = Number(payload.bytes);
    if (reported > pending.sizeBytes || (policy && reported > policy.maxBytes)) {
      try {
        await cloudinaryService.deleteAssetFromCloudinary({
          publicId: pending.publicId,
          resourceType: pending.resourceType,
          deliveryType: pending.deliveryType,
        });
      } catch {
        // Best-effort cleanup of oversized uploaded asset
      }
      await releaseAndVoidTicket();
      throw new AppError(413, 'Uploaded asset size exceeds reserved upload ticket size.', {
        code: 'UPLOAD_SIZE_MISMATCH',
      });
    }
  }

  pending.status = 'active';
  if (payload.version !== undefined && payload.version !== null) {
    pending.version = String(payload.version);
  }
  if (payload.secureUrl) {
    pending.secureUrl = payload.secureUrl;
  }
  if (payload.checksumSha256) {
    pending.checksumSha256 = payload.checksumSha256.toLowerCase();
  }
  if (payload.format) {
    pending.format = payload.format.toLowerCase();
  }
  pending.uploadTicketExpiresAt = null;
  await pending.save();

  return { file: pending.toSafeJSON(), alreadyCompleted: false };
};

module.exports = {
  CATEGORY_POLICIES,
  MIME_CATALOG,
  requireInstituteScope,
  getUploadMetadata,
  uploadFileDirect,
  createSignedUploadTicket,
  completeSignedUpload,
};
