// server/src/services/fileStorage.service.js
// Centralized tenant-scoped File Management & Storage service orchestrating validation, quotas & Cloudinary/DB persistence (Module 21).

const Announcement = require('../models/Announcement');
const Assignment = require('../models/Assignment');
const AssignmentSubmission = require('../models/AssignmentSubmission');
const Branch = require('../models/Branch');
const CommunityPost = require('../models/CommunityPost');
const File = require('../models/File');
const Institute = require('../models/Institute');
const StudyMaterial = require('../models/StudyMaterial');
const Question = require('../models/Question');
const User = require('../models/User');
const { PERMISSIONS, roleHasPermission } = require('../authorization/permissions');
const { ROLES, toCanonicalRole } = require('../authorization/roles');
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

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const formatCapabilities = ({ access, ctx, file }) => {
  const isUploader = String(file.uploadedBy) === String(access.userId);
  const canManage = roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE);
  const canDeletePerm = roleHasPermission(access.role, PERMISSIONS.FILE_DELETE);

  const canModifyScope =
    access.role === ROLES.INSTITUTE_ADMIN ||
    (access.role === ROLES.BRANCH_ADMIN &&
      (isUploader || (file.branchId && ctx.branchGrants.has(String(file.branchId))))) ||
    (['TUTOR', 'STUDENT'].includes(access.role) && isUploader);

  const previewSupported = Boolean(MIME_CATALOG[file.mimeType]?.previewable);
  const isActive = file.status === 'active';
  const isSoftDeleted = file.status === 'soft_deleted';

  return {
    previewSupported,
    canPreview: isActive && previewSupported,
    canDownload: isActive,
    canDelete: isActive && canDeletePerm && canModifyScope,
    canReplace: isActive && canDeletePerm && canModifyScope,
    canRestore: isSoftDeleted && canManage && canModifyScope,
    canPermanentDelete: (isActive || isSoftDeleted || file.status === 'delete_failed') && canManage && canModifyScope,
  };
};

const serializeWithDetails = (fileDoc, uploaderMap, capabilities) => {
  const safe = typeof fileDoc.toSafeJSON === 'function' ? fileDoc.toSafeJSON() : { ...fileDoc };
  if (safe.accessLevel !== 'public_branding') {
    delete safe.secureUrl;
  }
  delete safe.binaryData;
  const uploader = uploaderMap.get(String(safe.uploadedBy)) || null;
  return {
    ...safe,
    uploader,
    capabilities,
  };
};

const loadUploaderSummaryMap = async (instituteId, userIds) => {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map(String))];
  if (uniqueIds.length === 0) return new Map();
  const users = await User.find({ _id: { $in: uniqueIds }, instituteId })
    .select('fullName role')
    .lean();
  return new Map(
    users.map((u) => [
      String(u._id),
      {
        id: String(u._id),
        fullName: u.fullName || 'DIKSHA User',
        role: toCanonicalRole(u.role) || u.role,
      },
    ])
  );
};

const listFiles = async ({ access, institute, query }) => {
  const instituteId = requireInstituteScope(access);
  if (access.role === ROLES.SUPER_ADMIN || !roleHasPermission(access.role, PERMISSIONS.FILE_READ)) {
    throw AppError.forbidden('Your role does not have permission to list institute files.');
  }

  if (query.status && ['soft_deleted', 'delete_failed', 'deleted'].includes(query.status)) {
    if (!roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE)) {
      throw AppError.forbidden('Only institute or branch managers may inspect deleted or quarantined files.');
    }
  }

  const ctx = await fileAccessService.resolveFileActorContext(access, institute);
  if (access.role === ROLES.BRANCH_ADMIN && ctx.branchGrants.size === 0) {
    throw AppError.forbidden('You must be assigned to at least one branch to list institute files.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  const baseScope = fileAccessService.buildScopedListFilter({ access, ctx });
  const filter = {
    ...baseScope,
    status: query.status || 'active',
  };

  if (query.category) filter.category = query.category;
  if (query.resourceTypeRef) filter.resourceTypeRef = query.resourceTypeRef;
  if (query.resourceId) filter.resourceId = query.resourceId;
  if (query.branchId) {
    if (access.role === ROLES.BRANCH_ADMIN && !ctx.branchGrants.has(String(query.branchId))) {
      throw AppError.forbidden('Requested branch is outside your assigned scope.');
    }
    filter.branchId = query.branchId;
  }
  if (query.mimeType) filter.mimeType = query.mimeType.toLowerCase();
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search), 'i');
    filter.$and = [
      ...(filter.$and || []),
      { $or: [{ originalName: pattern }, { description: pattern }] },
    ];
  }

  const sortDir = query.sortOrder === 'asc' ? 1 : -1;
  const sortField = ['createdAt', 'sizeBytes', 'originalName'].includes(query.sortBy)
    ? query.sortBy
    : 'createdAt';

  const page = Number(query.page) || 1;
  const limit = Math.min(100, Number(query.limit) || 20);

  if (access.role === ROLES.INSTITUTE_ADMIN) {
    const [docs, total] = await Promise.all([
      File.find(filter)
        .byTenant(instituteId)
        .sort({ [sortField]: sortDir, _id: sortDir })
        .skip((page - 1) * limit)
        .limit(limit),
      File.countDocuments(filter).byTenant(instituteId),
    ]);
    const uploaderMap = await loadUploaderSummaryMap(
      instituteId,
      docs.map((d) => d.uploadedBy)
    );
    return {
      files: docs.map((d) =>
        serializeWithDetails(d, uploaderMap, formatCapabilities({ access, ctx, file: d }))
      ),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  const candidates = await File.find(filter)
    .byTenant(instituteId)
    .sort({ [sortField]: sortDir, _id: sortDir })
    .limit(500);

  const readable = [];
  for (const doc of candidates) {
    // Wait sequentially/linearly across candidate subset using shared actor context
    if (await fileAccessService.evaluateFileRead({ access, file: doc, ctx })) {
      readable.push(doc);
    }
  }

  const total = readable.length;
  const pagedDocs = readable.slice((page - 1) * limit, page * limit);
  const uploaderMap = await loadUploaderSummaryMap(
    instituteId,
    pagedDocs.map((d) => d.uploadedBy)
  );

  return {
    files: pagedDocs.map((d) =>
      serializeWithDetails(d, uploaderMap, formatCapabilities({ access, ctx, file: d }))
    ),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
};

const loadAuthorizedFile = async ({ access, institute, fileId, allowNonActive = false }) => {
  const instituteId = requireInstituteScope(access);
  const file = await File.findOne({ _id: fileId, status: { $ne: 'deleted' } }).byTenant(instituteId);
  if (!file) {
    throw AppError.notFound('File not found.');
  }
  const ctx = await fileAccessService.assertCanAccessFile({ access, institute, file });
  if (!allowNonActive && file.status !== 'active') {
    throw AppError.badRequest(`File is currently "${file.status}" and unavailable for delivery.`, {
      code: 'FILE_NOT_ACTIVE',
    });
  }
  return { file, ctx, instituteId };
};

const getFileDetails = async ({ access, institute, fileId }) => {
  const { file, ctx, instituteId } = await loadAuthorizedFile({
    access,
    institute,
    fileId,
    allowNonActive: true,
  });
  if (file.status !== 'active' && !roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE)) {
    throw AppError.notFound('File not found.');
  }
  const uploaderMap = await loadUploaderSummaryMap(instituteId, [file.uploadedBy]);
  return serializeWithDetails(file, uploaderMap, formatCapabilities({ access, ctx, file }));
};

const issueFileAccessUrl = async ({ access, institute, fileId, expiresInSeconds = 180 }) => {
  const { file } = await loadAuthorizedFile({ access, institute, fileId, allowNonActive: false });
  if (file.storageProvider === 'cloudinary') {
    const signed = cloudinaryService.generateSignedDeliveryUrl({
      publicId: file.publicId,
      resourceType: file.resourceType,
      format: file.format,
      deliveryType: file.deliveryType === 'upload' ? 'upload' : 'authenticated',
      expiresInSeconds,
    });
    return {
      fileId: String(file._id),
      provider: 'cloudinary',
      deliveryType: file.deliveryType,
      mimeType: file.mimeType,
      originalName: file.originalName,
      url: signed.url,
      expiresAt: signed.expiresAt,
      previewSupported: Boolean(MIME_CATALOG[file.mimeType]?.previewable),
    };
  }

  return {
    fileId: String(file._id),
    provider: 'mongodb',
    deliveryType: 'private_db',
    mimeType: file.mimeType,
    originalName: file.originalName,
    previewUrl: `/api/files/${file._id}/preview`,
    downloadUrl: `/api/files/${file._id}/download`,
    expiresAt: null,
    previewSupported: Boolean(MIME_CATALOG[file.mimeType]?.previewable),
  };
};

const getFileForDelivery = async ({ access, institute, fileId, mode = 'download', expiresInSeconds = 180 }) => {
  const { file, instituteId } = await loadAuthorizedFile({ access, institute, fileId, allowNonActive: false });

  if (mode === 'preview' && !MIME_CATALOG[file.mimeType]?.previewable) {
    throw AppError.badRequest(
      `Inline preview is not supported for "${file.originalName}" (${file.mimeType}). Download the file to view it.`,
      { code: 'PREVIEW_UNSUPPORTED' }
    );
  }

  if (file.storageProvider === 'cloudinary') {
    const signed = cloudinaryService.generateSignedDeliveryUrl({
      publicId: file.publicId,
      resourceType: file.resourceType,
      format: file.format,
      deliveryType: file.deliveryType === 'upload' ? 'upload' : 'authenticated',
      expiresInSeconds,
      attachmentFilename: mode === 'download' ? file.originalName : null,
    });
    return {
      delivery: 'signed_url',
      mode,
      fileId: String(file._id),
      originalName: file.originalName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      url: signed.url,
      expiresAt: signed.expiresAt,
    };
  }

  const withBinary = await File.findOne({ _id: file._id })
    .byTenant(instituteId)
    .select('+binaryData originalName mimeType sizeBytes checksumSha256')
    .lean();
  const raw = withBinary?.binaryData;
  const buffer = raw
    ? Buffer.isBuffer(raw)
      ? raw
      : Buffer.from(raw.buffer || raw)
    : null;
  if (!buffer || buffer.length === 0) {
    throw AppError.notFound('File binary payload could not be located in storage.');
  }

  return {
    delivery: 'stream',
    mode,
    fileId: String(file._id),
    originalName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: buffer.length,
    buffer,
  };
};

const SOFT_DELETE_RETENTION_DAYS = 30;

const assertNoActiveResourceReference = async (instituteId, file) => {
  if (file.resourceTypeRef === 'Announcement' && file.resourceId) {
    const activeAnn = await Announcement.exists({
      _id: file.resourceId,
      status: { $ne: 'archived' },
      $or: [{ 'attachments.attachmentId': file._id }, { 'attachments.fileId': file._id }],
    }).byTenant(instituteId);
    if (activeAnn) {
      throw new AppError(409, 'File is currently attached to an active announcement. Detach or replace it first.', {
        code: 'FILE_IN_USE',
      });
    }
  }

  if (file.resourceTypeRef === 'CommunityPost' && file.resourceId) {
    const activePost = await CommunityPost.exists({
      _id: file.resourceId,
      status: 'active',
      $or: [{ 'attachments.attachmentId': file._id }, { 'attachments.fileId': file._id }],
    }).byTenant(instituteId);
    if (activePost) {
      throw new AppError(409, 'File is currently attached to an active community post. Detach or replace it first.', {
        code: 'FILE_IN_USE',
      });
    }
  }

  const activeMaterial = await StudyMaterial.exists({
    fileId: file._id,
    status: { $in: ['draft', 'scheduled', 'published'] },
  }).byTenant(instituteId);
  if (activeMaterial) {
    throw new AppError(409, 'File is currently attached to an active study material. Archive or detach it first.', {
      code: 'FILE_IN_USE',
    });
  }

  const [activeAssignmentRef, activeSubmissionRef, activeQuestionRef] = await Promise.all([
    Assignment.exists({
      referenceFileIds: file._id,
      status: { $in: ['draft', 'scheduled', 'published', 'closed'] },
    }).byTenant(instituteId),
    AssignmentSubmission.exists({ fileIds: file._id }).byTenant(instituteId),
    Question.exists({
      $or: [{ attachmentFileIds: file._id }, { 'options.attachmentFileId': file._id }],
      status: { $in: ['draft', 'published'] },
    }).byTenant(instituteId),
  ]);
  if (activeAssignmentRef || activeSubmissionRef || activeQuestionRef) {
    throw new AppError(409, 'File is currently attached to an active assignment, submission, or question.', {
      code: 'FILE_IN_USE',
    });
  }

  const [usedAsAvatar, usedAsBranding, managedBranding] = await Promise.all([
    User.exists({ instituteId, status: 'active', 'profile.avatarFileId': file._id }),
    Institute.exists({
      _id: instituteId,
      $or: [{ 'branding.logoFileId': file._id }, { 'branding.faviconFileId': file._id }],
    }),
    File.db.pool.query('SELECT 1 FROM institute_brand_profiles WHERE institute_id = $1 AND $2 IN (logo_file_id, favicon_file_id)',
      [String(instituteId), String(file._id)]),
  ]);

  if (usedAsAvatar || usedAsBranding || managedBranding.rowCount) {
    throw new AppError(409, 'File is currently referenced as an active profile avatar or branding asset.', {
      code: 'FILE_IN_USE',
    });
  }
};

const softDeleteFile = async ({ access, institute, userId, fileId }) => {
  const instituteId = requireInstituteScope(access);
  const file = await File.findOne({ _id: fileId, status: { $ne: 'deleted' } }).byTenant(instituteId);
  if (!file) throw AppError.notFound('File not found.');

  await fileAccessService.assertCanModifyFile({ access, institute, file, action: 'delete' });

  if (file.status === 'soft_deleted') {
    throw AppError.badRequest('File is already in trash.', { code: 'ALREADY_SOFT_DELETED' });
  }
  if (file.status !== 'active') {
    throw AppError.badRequest(`File in "${file.status}" state cannot be soft-deleted.`, {
      code: 'INVALID_FILE_STATE',
    });
  }

  await assertNoActiveResourceReference(instituteId, file);

  const now = new Date();
  const restoreExpiresAt = new Date(now.getTime() + SOFT_DELETE_RETENTION_DAYS * 86400_000);
  await storageQuotaService.markQuotaSoftDeleted({ instituteId, file });

  file.status = 'soft_deleted';
  file.deletedAt = now;
  file.deletedBy = userId;
  file.restoreExpiresAt = restoreExpiresAt;
  file.quotaCounted = false;
  await file.save();

  return { file: file.toSafeJSON() };
};

const restoreFile = async ({ access, institute, fileId }) => {
  const instituteId = requireInstituteScope(access);
  const file = await File.findOne({ _id: fileId, status: { $ne: 'deleted' } }).byTenant(instituteId);
  if (!file) throw AppError.notFound('File not found.');

  await fileAccessService.assertCanModifyFile({ access, institute, file, action: 'manage' });
  if (file.status !== 'soft_deleted') {
    throw AppError.badRequest('Only soft-deleted files can be restored.', { code: 'INVALID_FILE_STATE' });
  }

  await storageQuotaService.restoreSoftDeletedQuota({ instituteId, file, institute });

  file.status = 'active';
  file.deletedAt = null;
  file.deletedBy = null;
  file.restoreExpiresAt = null;
  file.quotaCounted = true;
  await file.save();

  return { file: file.toSafeJSON() };
};

const executePermanentRemoval = async ({ instituteId, userId, file }) => {
  const wasActive = file.status === 'active';
  const trackedBytes = Number(file.quotaReservedBytes || file.sizeBytes || 0);

  if (file.storageProvider === 'cloudinary') {
    try {
      await cloudinaryService.deleteAssetFromCloudinary({
        publicId: file.publicId,
        resourceType: file.resourceType,
        deliveryType: file.deliveryType === 'upload' ? 'upload' : 'authenticated',
      });
    } catch (err) {
      if (wasActive && file.quotaCounted) {
        await storageQuotaService.markQuotaSoftDeleted({ instituteId, file });
        file.quotaCounted = false;
      }
      file.status = 'delete_failed';
      file.deletedAt = file.deletedAt || new Date();
      file.deletedBy = file.deletedBy || userId;
      file.purgeAttemptCount = Number(file.purgeAttemptCount || 0) + 1;
      file.purgeError = err.message || 'Cloud storage deletion failed.';
      await file.save();
      throw err;
    }
  }

  if (wasActive && file.quotaCounted) {
    await storageQuotaService.markQuotaSoftDeleted({ instituteId, file });
  }
  if (trackedBytes > 0) {
    await storageQuotaService.releaseSoftDeletedQuota({ instituteId, sizeBytes: trackedBytes });
  }

  file.status = 'deleted';
  file.quotaCounted = false;
  file.binaryData = null;
  file.purgeError = null;
  file.deletedAt = file.deletedAt || new Date();
  file.deletedBy = file.deletedBy || userId;
  await file.save();

  return file;
};

const permanentDeleteFile = async ({ access, institute, userId, fileId }) => {
  const instituteId = requireInstituteScope(access);
  const file = await File.findOne({ _id: fileId, status: { $ne: 'deleted' } }).byTenant(instituteId);
  if (!file) throw AppError.notFound('File not found.');

  await fileAccessService.assertCanModifyFile({ access, institute, file, action: 'manage' });
  await assertNoActiveResourceReference(instituteId, file);

  const purged = await executePermanentRemoval({ instituteId, userId, file });
  return { deletedFileId: String(purged._id), status: purged.status };
};

const replaceFile = async ({ access, institute, userId, fileId, body, uploadedFile }) => {
  const instituteId = requireInstituteScope(access);
  const oldFile = await File.findOne({ _id: fileId, status: { $ne: 'deleted' } }).byTenant(instituteId);
  if (!oldFile) throw AppError.notFound('Target file not found.');

  await fileAccessService.assertCanModifyFile({ access, institute, file: oldFile, action: 'delete' });
  if (oldFile.status !== 'active') {
    throw AppError.badRequest('Only active files can be replaced.', { code: 'INVALID_FILE_STATE' });
  }

  const uploaded = await uploadFileDirect({
    access,
    institute,
    userId,
    metadata: {
      category: oldFile.category,
      resourceTypeRef: oldFile.resourceTypeRef,
      resourceId: oldFile.resourceId ? String(oldFile.resourceId) : null,
      ownerType: oldFile.ownerType,
      ownerId: oldFile.ownerId ? String(oldFile.ownerId) : null,
      branchId: oldFile.branchId ? String(oldFile.branchId) : null,
      accessLevel: oldFile.accessLevel,
      description: body.description !== undefined ? body.description : oldFile.description,
      clientRequestId: body.clientRequestId,
    },
    file: uploadedFile,
  });

  const newFileId = uploaded.file._id;
  await File.updateOne({ _id: newFileId }, { $set: { replacesFileId: oldFile._id } }).byTenant(instituteId);

  const now = new Date();
  await storageQuotaService.markQuotaSoftDeleted({ instituteId, file: oldFile });
  oldFile.status = 'soft_deleted';
  oldFile.deletedAt = now;
  oldFile.deletedBy = userId;
  oldFile.restoreExpiresAt = new Date(now.getTime() + SOFT_DELETE_RETENTION_DAYS * 86400_000);
  oldFile.replacedByFileId = newFileId;
  oldFile.quotaCounted = false;
  await oldFile.save();

  const hydratedNew = await File.findOne({ _id: newFileId }).byTenant(instituteId);
  return {
    previousFileId: String(oldFile._id),
    file: hydratedNew ? hydratedNew.toSafeJSON() : uploaded.file,
  };
};

const scopeOrphanFilterForActor = (access, now, { includeSoftDeletedExpired = true } = {}) => {
  const statusConditions = [
    { status: 'delete_failed' },
    { status: 'pending', uploadTicketExpiresAt: { $lt: now } },
  ];
  if (includeSoftDeletedExpired) {
    statusConditions.push({ status: 'soft_deleted', restoreExpiresAt: { $lt: now } });
  }

  if (access.role === ROLES.BRANCH_ADMIN) {
    return {
      $and: [
        {
          $or: [
            { branchId: { $in: [...access.branchGrants.keys()] } },
            { uploadedBy: access.userId },
          ],
        },
        { $or: statusConditions },
      ],
    };
  }

  return { $or: statusConditions };
};

const detectOrphans = async ({ access }) => {
  const instituteId = requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE) || access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Only institute or branch managers can audit orphaned files.');
  }
  if (access.role === ROLES.BRANCH_ADMIN && (!access.branchGrants || access.branchGrants.size === 0)) {
    throw AppError.forbidden('You must be assigned to at least one branch to inspect orphaned files.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  const now = new Date();
  const docs = await File.find(scopeOrphanFilterForActor(access, now))
    .byTenant(instituteId)
    .sort({ updatedAt: -1 })
    .limit(200);

  return {
    orphans: docs.map((d) => ({
      ...d.toSafeJSON(),
      orphanReason:
        d.status === 'delete_failed'
          ? 'remote_delete_failed'
          : d.status === 'pending'
            ? 'expired_upload_ticket'
            : 'expired_soft_delete',
    })),
    counts: {
      total: docs.length,
      deleteFailed: docs.filter((d) => d.status === 'delete_failed').length,
      expiredTickets: docs.filter((d) => d.status === 'pending').length,
      expiredSoftDeletes: docs.filter((d) => d.status === 'soft_deleted').length,
    },
  };
};

const cleanupOrphans = async ({ access, userId, options }) => {
  const instituteId = requireInstituteScope(access);
  if (!roleHasPermission(access.role, PERMISSIONS.FILE_MANAGE) || access.role === ROLES.SUPER_ADMIN) {
    throw AppError.forbidden('Only institute or branch managers can clean up orphaned files.');
  }
  if (access.role === ROLES.BRANCH_ADMIN && (!access.branchGrants || access.branchGrants.size === 0)) {
    throw AppError.forbidden('You must be assigned to at least one branch to clean up orphaned files.', {
      code: 'BRANCH_ACCESS_REQUIRED',
    });
  }

  const now = new Date();
  const baseFilter = scopeOrphanFilterForActor(access, now, {
    includeSoftDeletedExpired: Boolean(options.includeSoftDeletedExpired),
  });

  const candidates = await File.find(baseFilter)
    .byTenant(instituteId)
    .sort({ updatedAt: 1 })
    .limit(options.maxDelete || 50);

  if (options.dryRun) {
    return {
      dryRun: true,
      inspected: candidates.length,
      cleaned: 0,
      failed: 0,
      candidateIds: candidates.map((c) => String(c._id)),
    };
  }

  let cleaned = 0;
  let failed = 0;
  const failures = [];

  for (const doc of candidates) {
    try {
      if (doc.status === 'pending') {
        if (doc.quotaCounted && doc.quotaReservedBytes > 0) {
          await storageQuotaService.rollbackReservation({
            instituteId,
            category: doc.category,
            sizeBytes: doc.quotaReservedBytes,
          });
        }
        doc.quotaCounted = false;
        doc.status = 'deleted';
        await doc.save();
      } else {
        await executePermanentRemoval({ instituteId, userId, file: doc });
      }
      cleaned += 1;
    } catch (err) {
      failed += 1;
      failures.push({ fileId: String(doc._id), message: err.message });
    }
  }

  return {
    dryRun: false,
    inspected: candidates.length,
    cleaned,
    failed,
    failures,
  };
};

module.exports = {
  CATEGORY_POLICIES,
  MIME_CATALOG,
  requireInstituteScope,
  getUploadMetadata,
  uploadFileDirect,
  createSignedUploadTicket,
  completeSignedUpload,
  listFiles,
  getFileDetails,
  issueFileAccessUrl,
  getFileForDelivery,
  formatCapabilities,
  serializeWithDetails,
  loadUploaderSummaryMap,
  softDeleteFile,
  restoreFile,
  permanentDeleteFile,
  replaceFile,
  detectOrphans,
  cleanupOrphans,
};
