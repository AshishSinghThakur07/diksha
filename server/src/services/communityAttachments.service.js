// server/src/services/communityAttachments.service.js
// Private, tenant- & community-scoped file upload/download/cleanup service reusing DIKSHA attachment validators (Module 20).

const crypto = require('crypto');
const CommunityAttachment = require('../models/CommunityAttachment');
const AppError = require('../utils/AppError');
const {
  MAX_ATTACHMENT_BYTES,
  validateAttachmentFile,
  uploadMiddleware,
} = require('./announcementAttachments.service');

const MAX_ATTACHMENTS_PER_POST = 5;

const saveCommunityAttachment = async ({ instituteId, communityId, batchId, postId, userId, file }) => {
  const { safeName, ext } = validateAttachmentFile(file);
  const existingCount = await CommunityAttachment.countDocuments({ postId }).byTenant(instituteId);
  if (existingCount >= MAX_ATTACHMENTS_PER_POST) {
    throw AppError.badRequest(`Maximum ${MAX_ATTACHMENTS_PER_POST} attachments allowed per post.`, {
      code: 'ATTACHMENT_LIMIT_REACHED',
    });
  }

  const checksumSha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');

  const doc = await CommunityAttachment.create({
    instituteId,
    communityId,
    batchId,
    postId,
    uploadedBy: userId,
    originalName: safeName,
    mimeType: file.mimetype,
    extension: ext,
    sizeBytes: file.size,
    checksumSha256,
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

const getCommunityAttachmentForDownload = async ({ instituteId, communityId, attachmentId }) => {
  const doc = await CommunityAttachment.findOne({ _id: attachmentId, communityId })
    .byTenant(instituteId)
    .select('+binaryData originalName mimeType sizeBytes postId')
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

const deleteCommunityAttachmentRecord = async ({ instituteId, postId, attachmentId }) => {
  const res = await CommunityAttachment.deleteOne({ _id: attachmentId, postId }).byTenant(instituteId);
  return res.deletedCount > 0;
};

const cleanupPostAttachments = async ({ instituteId, postId }) => {
  await CommunityAttachment.deleteMany({ postId }).byTenant(instituteId);
};

module.exports = {
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_POST,
  uploadMiddleware,
  saveCommunityAttachment,
  getCommunityAttachmentForDownload,
  deleteCommunityAttachmentRecord,
  cleanupPostAttachments,
};
