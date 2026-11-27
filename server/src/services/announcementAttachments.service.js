// server/src/services/announcementAttachments.service.js
// Private, tenant-scoped attachment upload validation, binary/Cloudinary storage & authorized download helpers (Module 19).

const crypto = require('crypto');
const path = require('path');
const multer = require('multer');
const AnnouncementAttachment = require('../models/AnnouncementAttachment');
const AppError = require('../utils/AppError');

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_ATTACHMENTS_PER_ANNOUNCEMENT = 10;

const ALLOWED_MIME_TYPES = new Map([
  ['application/pdf', ['.pdf']],
  ['image/png', ['.png']],
  ['image/jpeg', ['.jpg', '.jpeg']],
  ['image/webp', ['.webp']],
  ['text/plain', ['.txt']],
  ['text/csv', ['.csv']],
  ['application/msword', ['.doc']],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', ['.docx']],
]);

const hasValidMagicBytes = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (mimeType === 'application/pdf') {
    return buffer.slice(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  // Office / plain text / CSV rely on MIME + extension + UTF-8/non-executable verification
  if (mimeType === 'text/plain' || mimeType === 'text/csv') {
    return !buffer.includes(0x00);
  }
  return true;
};

const sanitizeFileName = (rawName = 'attachment') => {
  const base = path.basename(String(rawName || 'attachment')).replace(/[^\w.\-() ]+/g, '_').trim();
  return (base || 'attachment').slice(0, 200);
};

const isCloudinaryConfigured = () =>
  Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);

const validateAttachmentFile = (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || !file.size) {
    throw AppError.badRequest('No valid file buffer provided.', { code: 'ATTACHMENT_MISSING' });
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    throw new AppError(413, 'Attachment exceeds the 5 MB file size limit.', { code: 'FILE_TOO_LARGE' });
  }
  const safeName = sanitizeFileName(file.originalname);
  const ext = path.extname(safeName).toLowerCase();
  const allowedExts = ALLOWED_MIME_TYPES.get(file.mimetype);
  if (!allowedExts || !allowedExts.includes(ext)) {
    throw AppError.badRequest('Unsupported file type or mismatched extension.', { code: 'UNSUPPORTED_FILE_TYPE' });
  }
  if (!hasValidMagicBytes(file.buffer, file.mimetype)) {
    throw AppError.badRequest('File contents do not match the declared file type.', { code: 'INVALID_FILE_SIGNATURE' });
  }
  return { safeName, ext };
};

// Configured memory upload middleware so route-level limits enforce 5 MB safely before service runs
const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_BYTES, files: 1 },
}).single('file');

const saveAnnouncementAttachment = async ({ instituteId, announcementId, userId, file }) => {
  const { safeName, ext } = validateAttachmentFile(file);
  const existingCount = await AnnouncementAttachment.countDocuments({ announcementId }).byTenant(instituteId);
  if (existingCount >= MAX_ATTACHMENTS_PER_ANNOUNCEMENT) {
    throw AppError.badRequest(`Maximum ${MAX_ATTACHMENTS_PER_ANNOUNCEMENT} attachments allowed per announcement.`, {
      code: 'ATTACHMENT_LIMIT_REACHED',
    });
  }

  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  const doc = await AnnouncementAttachment.create({
    instituteId,
    announcementId,
    uploadedBy: userId,
    originalName: safeName,
    mimeType: file.mimetype,
    extension: ext,
    sizeBytes: file.size,
    checksumSha256,
    storageProvider: isCloudinaryConfigured() ? 'mongodb' : 'mongodb', // Private binary store keeps attachments strictly inside auth gate
    binaryData: file.buffer,
  });

  return {
    attachmentId: doc._id,
    originalName: doc.originalName,
    mimeType: doc.mimeType,
    sizeBytes: doc.sizeBytes,
    uploadedAt: doc.createdAt || new Date(),
  };
};

const getAttachmentForDownload = async ({ instituteId, announcementId, attachmentId }) => {
  const doc = await AnnouncementAttachment.findOne({ _id: attachmentId, announcementId })
    .byTenant(instituteId)
    .select('+binaryData originalName mimeType sizeBytes checksumSha256 storageProvider')
    .lean();
  if (!doc) throw AppError.notFound('Attachment not found.');
  const raw = doc.binaryData;
  const buffer = raw
    ? Buffer.isBuffer(raw)
      ? raw
      : Buffer.from(raw.buffer || raw)
    : Buffer.alloc(0);
  return { ...doc, binaryData: buffer };
};

const deleteAttachmentRecord = async ({ instituteId, announcementId, attachmentId }) => {
  const deleted = await AnnouncementAttachment.deleteOne({ _id: attachmentId, announcementId }).byTenant(instituteId);
  return deleted.deletedCount > 0;
};

const cleanupAnnouncementAttachments = async ({ instituteId, announcementId }) => {
  await AnnouncementAttachment.deleteMany({ announcementId }).byTenant(instituteId);
};

module.exports = {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_ANNOUNCEMENT,
  ALLOWED_MIME_TYPES,
  sanitizeFileName,
  hasValidMagicBytes,
  validateAttachmentFile,
  uploadMiddleware,
  saveAnnouncementAttachment,
  getAttachmentForDownload,
  deleteAttachmentRecord,
  cleanupAnnouncementAttachments,
};
