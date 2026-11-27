// server/src/validators/file.validator.js
// Strict Zod schemas for DIKSHA File Management & Storage API (Module 21).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  FILE_CATEGORIES,
  FILE_STATUSES,
  ACCESS_LEVELS,
  RESOURCE_TYPE_REFS,
  OWNER_TYPES,
} = require('../models/File');

const optionalObjectId = z.union([objectIdSchema, z.null(), z.literal('')]).optional().transform((v) => (v ? v : null));

const uploadMetadataSchema = z.strictObject({
  category:        z.enum(FILE_CATEGORIES).optional().default('general_document'),
  resourceTypeRef: z.enum(RESOURCE_TYPE_REFS).optional().default('None'),
  resourceId:      optionalObjectId,
  ownerType:       z.enum(OWNER_TYPES).optional(),
  ownerId:         optionalObjectId,
  branchId:        optionalObjectId,
  accessLevel:     z.enum(ACCESS_LEVELS).optional(),
  description:     z.string().trim().max(500).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const uploadSignatureSchema = z.strictObject({
  category:        z.enum(FILE_CATEGORIES).optional().default('general_document'),
  originalName:    z.string().trim().min(1, 'Original filename is required.').max(255),
  mimeType:        z.string().trim().min(3, 'Valid MIME type is required.').max(160),
  sizeBytes:       z.coerce.number().int().min(1, 'File size must be greater than 0 bytes.'),
  resourceTypeRef: z.enum(RESOURCE_TYPE_REFS).optional().default('None'),
  resourceId:      optionalObjectId,
  ownerType:       z.enum(OWNER_TYPES).optional(),
  ownerId:         optionalObjectId,
  branchId:        optionalObjectId,
  accessLevel:     z.enum(ACCESS_LEVELS).optional(),
  description:     z.string().trim().max(500).optional().default(''),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const completeUploadSchema = z.strictObject({
  fileId:         objectIdSchema,
  publicId:       z.string().trim().min(3).max(400).optional(),
  version:        z.union([z.string().trim().max(40), z.number().int()]).optional(),
  secureUrl:      z.string().trim().max(1000).optional(),
  checksumSha256: z.string().trim().regex(/^[a-f0-9]{64}$/i, 'checksumSha256 must be a 64-character hex string.').optional(),
  bytes:          z.coerce.number().int().min(1).optional(),
  format:         z.string().trim().max(24).optional(),
});

const fileIdParamSchema = z.strictObject({
  id: objectIdSchema,
});

const listFilesQuerySchema = z.object({
  category:        z.enum(FILE_CATEGORIES).optional(),
  status:          z.enum(FILE_STATUSES).optional().default('active'),
  resourceTypeRef: z.enum(RESOURCE_TYPE_REFS).optional(),
  resourceId:      objectIdSchema.optional(),
  branchId:        objectIdSchema.optional(),
  search:          z.string().trim().max(120).optional(),
  mimeType:        z.string().trim().max(120).optional(),
  page:            z.coerce.number().int().min(1).optional().default(1),
  limit:           z.coerce.number().int().min(1).max(100).optional().default(20),
  sortBy:          z.enum(['createdAt', 'sizeBytes', 'originalName']).optional().default('createdAt'),
  sortOrder:       z.enum(['asc', 'desc']).optional().default('desc'),
});

const accessUrlQuerySchema = z.object({
  expiresInSeconds: z.coerce.number().int().min(30).max(900).optional().default(180),
});

const replaceFileSchema = z.strictObject({
  description:     z.string().trim().max(500).optional(),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const cleanupOrphansSchema = z.strictObject({
  dryRun:                    z.boolean().optional().default(true),
  maxDelete:                 z.coerce.number().int().min(1).max(200).optional().default(50),
  includeSoftDeletedExpired: z.boolean().optional().default(false),
});

module.exports = {
  parse,
  uploadMetadataSchema,
  uploadSignatureSchema,
  completeUploadSchema,
  fileIdParamSchema,
  listFilesQuerySchema,
  accessUrlQuerySchema,
  replaceFileSchema,
  cleanupOrphansSchema,
};
