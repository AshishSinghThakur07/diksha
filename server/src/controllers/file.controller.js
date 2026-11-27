// server/src/controllers/file.controller.js
// HTTP request handlers for centralized File Management & Storage API (Module 21).

const fileStorageService = require('../services/fileStorage.service');
const AppError = require('../utils/AppError');
const {
  parse,
  uploadMetadataSchema,
  uploadSignatureSchema,
  completeUploadSchema,
} = require('../validators/file.validator');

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

module.exports = {
  getMetadata,
  uploadFile,
  requestUploadSignature,
  completeUpload,
};
