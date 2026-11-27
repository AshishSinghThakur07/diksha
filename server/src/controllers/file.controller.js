// server/src/controllers/file.controller.js
// HTTP request handlers for centralized File Management & Storage API (Module 21).

const fileStorageService = require('../services/fileStorage.service');
const storageQuotaService = require('../services/storageQuota.service');
const AppError = require('../utils/AppError');
const {
  parse,
  uploadMetadataSchema,
  uploadSignatureSchema,
  completeUploadSchema,
  fileIdParamSchema,
  listFilesQuerySchema,
  accessUrlQuerySchema,
  replaceFileSchema,
  cleanupOrphansSchema,
} = require('../validators/file.validator');

const encodeContentDisposition = (dispositionType, filename = 'file') => {
  const safeAscii = String(filename || 'file').replace(/["\r\n\\]/g, '_');
  const encoded = encodeURIComponent(filename || 'file').replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${dispositionType}; filename="${safeAscii}"; filename*=UTF-8''${encoded}`;
};

const getMetadata = async (req, res, next) => {
  try {
    const data = fileStorageService.getUploadMetadata();
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const uploadFile = async (req, res, next) => {
  try {
    if (!req.file) {
      throw AppError.badRequest('No file attached under field "file".', { code: 'ATTACHMENT_MISSING' });
    }
    const metadata = parse(uploadMetadataSchema, req.body);
    const result = await fileStorageService.uploadFileDirect({
      access: req.access,
      institute: req.institute,
      userId: req.user._id,
      metadata,
      file: req.file,
    });
    res.status(result.deduplicated ? 200 : 201).json({
      success: true,
      message: result.deduplicated ? 'Existing file returned for duplicate request.' : 'File uploaded successfully.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const requestUploadSignature = async (req, res, next) => {
  try {
    const payload = parse(uploadSignatureSchema, req.body);
    const result = await fileStorageService.createSignedUploadTicket({
      access: req.access,
      institute: req.institute,
      userId: req.user._id,
      payload,
    });
    res.status(201).json({
      success: true,
      message: 'Signed upload ticket issued.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const completeUpload = async (req, res, next) => {
  try {
    const payload = parse(completeUploadSchema, req.body);
    const result = await fileStorageService.completeSignedUpload({
      access: req.access,
      userId: req.user._id,
      payload,
    });
    res.status(200).json({
      success: true,
      message: 'Signed upload finalized.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

const listFiles = async (req, res, next) => {
  try {
    const query = parse(listFilesQuerySchema, req.query);
    const data = await fileStorageService.listFiles({
      access: req.access,
      institute: req.institute,
      query,
    });
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

const getFileById = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const file = await fileStorageService.getFileDetails({
      access: req.access,
      institute: req.institute,
      fileId: id,
    });
    res.status(200).json({ success: true, data: { file } });
  } catch (error) {
    next(error);
  }
};

const getFileAccess = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const { expiresInSeconds } = parse(accessUrlQuerySchema, req.query);
    const accessPayload = await fileStorageService.issueFileAccessUrl({
      access: req.access,
      institute: req.institute,
      fileId: id,
      expiresInSeconds,
    });
    res.status(200).json({ success: true, data: accessPayload });
  } catch (error) {
    next(error);
  }
};

const sendDeliveryResponse = (req, res, payload) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  });

  if (payload.delivery === 'signed_url') {
    if (String(req.query?.redirect) === '1' || String(req.query?.redirect) === 'true') {
      return res.redirect(302, payload.url);
    }
    return res.status(200).json({
      success: true,
      data: payload,
    });
  }

  const dispositionType = payload.mode === 'preview' ? 'inline' : 'attachment';
  res.set({
    'Content-Type': payload.mimeType,
    'Content-Length': String(payload.sizeBytes),
    'Content-Disposition': encodeContentDisposition(dispositionType, payload.originalName),
  });
  return res.status(200).send(payload.buffer);
};

const previewFile = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const { expiresInSeconds } = parse(accessUrlQuerySchema, req.query);
    const payload = await fileStorageService.getFileForDelivery({
      access: req.access,
      institute: req.institute,
      fileId: id,
      mode: 'preview',
      expiresInSeconds,
    });
    return sendDeliveryResponse(req, res, payload);
  } catch (error) {
    return next(error);
  }
};

const downloadFile = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const { expiresInSeconds } = parse(accessUrlQuerySchema, req.query);
    const payload = await fileStorageService.getFileForDelivery({
      access: req.access,
      institute: req.institute,
      fileId: id,
      mode: 'download',
      expiresInSeconds,
    });
    return sendDeliveryResponse(req, res, payload);
  } catch (error) {
    return next(error);
  }
};

const softDeleteFile = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const result = await fileStorageService.softDeleteFile({
      access: req.access,
      institute: req.institute,
      userId: req.user._id,
      fileId: id,
    });
    res.status(200).json({ success: true, message: 'File moved to trash.', data: result });
  } catch (error) {
    next(error);
  }
};

const restoreFile = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const result = await fileStorageService.restoreFile({
      access: req.access,
      institute: req.institute,
      fileId: id,
    });
    res.status(200).json({ success: true, message: 'File restored successfully.', data: result });
  } catch (error) {
    next(error);
  }
};

const permanentDeleteFile = async (req, res, next) => {
  try {
    const { id } = parse(fileIdParamSchema, req.params);
    const result = await fileStorageService.permanentDeleteFile({
      access: req.access,
      institute: req.institute,
      userId: req.user._id,
      fileId: id,
    });
    res.status(200).json({ success: true, message: 'File permanently deleted.', data: result });
  } catch (error) {
    next(error);
  }
};

const replaceFile = async (req, res, next) => {
  try {
    if (!req.file) {
      throw AppError.badRequest('No replacement file attached under field "file".', { code: 'ATTACHMENT_MISSING' });
    }
    const { id } = parse(fileIdParamSchema, req.params);
    const body = parse(replaceFileSchema, req.body);
    const result = await fileStorageService.replaceFile({
      access: req.access,
      institute: req.institute,
      userId: req.user._id,
      fileId: id,
      body,
      uploadedFile: req.file,
    });
    res.status(200).json({ success: true, message: 'File replaced successfully.', data: result });
  } catch (error) {
    next(error);
  }
};

const detectOrphans = async (req, res, next) => {
  try {
    const result = await fileStorageService.detectOrphans({ access: req.access });
    res.status(200).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
};

const cleanupOrphans = async (req, res, next) => {
  try {
    const options = parse(cleanupOrphansSchema, req.body);
    const result = await fileStorageService.cleanupOrphans({
      access: req.access,
      userId: req.user._id,
      options,
    });
    res.status(200).json({ success: true, message: 'Orphan cleanup evaluated.', data: result });
  } catch (error) {
    next(error);
  }
};

const getStorageUsage = async (req, res, next) => {
  try {
    const usage = await storageQuotaService.getStorageUsage({
      access: req.access,
      institute: req.institute,
    });
    res.status(200).json({ success: true, data: { usage } });
  } catch (error) {
    next(error);
  }
};

const reconcileStorageUsage = async (req, res, next) => {
  try {
    const usage = await storageQuotaService.reconcileQuotaFromFiles({
      access: req.access,
      institute: req.institute,
    });
    res.status(200).json({ success: true, message: 'Storage usage reconciled.', data: { usage } });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetadata,
  getStorageUsage,
  reconcileStorageUsage,
  uploadFile,
  requestUploadSignature,
  completeUpload,
  listFiles,
  getFileById,
  getFileAccess,
  previewFile,
  downloadFile,
  softDeleteFile,
  restoreFile,
  permanentDeleteFile,
  replaceFile,
  detectOrphans,
  cleanupOrphans,
};
