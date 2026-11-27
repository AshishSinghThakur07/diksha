// server/src/validators/studyMaterial.validator.js
// Strict Zod schemas for DIKSHA Study Material Management System (Module 22).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  MATERIAL_STATUS,
  MATERIAL_TYPES,
  AUDIENCE_TYPES,
  DIFFICULTY_LEVELS,
  MATERIAL_LANGUAGES,
  normalizeExternalUrl,
} = require('../models/StudyMaterial');

const optionalObjectId = z
  .union([objectIdSchema, z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

const optionalChapterNumber = z
  .union([z.coerce.number().int().min(1).max(999), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const optionalDate = z
  .union([z.coerce.date(), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const externalUrlField = z
  .union([z.string().trim().max(2000), z.null(), z.literal('')])
  .optional()
  .superRefine((val, ctx) => {
    if (!val) return;
    const check = normalizeExternalUrl(val);
    if (!check.valid) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.reason });
    }
  })
  .transform((val) => {
    if (val === undefined) return undefined;
    if (!val) return null;
    const check = normalizeExternalUrl(val);
    return check.valid ? check.url : val;
  });

const tagsField = z
  .array(z.string().trim().min(1).max(40))
  .max(15, 'At most 15 tags are allowed.')
  .optional()
  .default([]);

const materialIdParamSchema = z.strictObject({
  id: objectIdSchema,
});

const subjectIdParamSchema = z.strictObject({
  subjectId: objectIdSchema,
});

const batchIdParamSchema = z.strictObject({
  batchId: objectIdSchema,
});

const createMaterialSchema = z.strictObject({
  title:             z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
  description:       z.string().trim().max(2000).optional().default(''),
  branchId:          optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId:          optionalObjectId,
  subjectId:         optionalObjectId,
  chapterNumber:     optionalChapterNumber,
  chapterTitle:      z.string().trim().max(150).optional().default(''),
  topic:             z.string().trim().max(150).optional().default(''),
  category:          z.string().trim().min(2).max(80).optional().default('Class Notes'),
  materialType:      z.enum(Object.values(MATERIAL_TYPES)).optional().default(MATERIAL_TYPES.FILE),
  fileId:            optionalObjectId,
  externalUrl:       externalUrlField,
  audienceType:      z.enum(Object.values(AUDIENCE_TYPES)).optional().default(AUDIENCE_TYPES.INSTITUTE),
  batchIds:          z.array(objectIdSchema).max(100).optional().default([]),
  studentIds:        z.array(objectIdSchema).max(200).optional().default([]),
  parentVisible:     z.boolean().optional().default(false),
  tags:              tagsField,
  language:          z.enum(MATERIAL_LANGUAGES).optional().default('en'),
  difficultyLevel:   z.enum(DIFFICULTY_LEVELS).optional().default('all'),
  status:            z.enum([MATERIAL_STATUS.DRAFT, MATERIAL_STATUS.SCHEDULED, MATERIAL_STATUS.PUBLISHED]).optional().default(MATERIAL_STATUS.DRAFT),
  scheduledAt:       optionalDate,
  clientRequestId:   z.string().trim().min(1).max(120).optional(),
});

const updateMaterialSchema = z.strictObject({
  title:             z.string().trim().min(3).max(200).optional(),
  description:       z.string().trim().max(2000).optional(),
  branchId:          optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId:          optionalObjectId,
  subjectId:         optionalObjectId,
  chapterNumber:     optionalChapterNumber,
  chapterTitle:      z.string().trim().max(150).optional(),
  topic:             z.string().trim().max(150).optional(),
  category:          z.string().trim().min(2).max(80).optional(),
  materialType:      z.enum(Object.values(MATERIAL_TYPES)).optional(),
  fileId:            optionalObjectId,
  externalUrl:       externalUrlField,
  audienceType:      z.enum(Object.values(AUDIENCE_TYPES)).optional(),
  batchIds:          z.array(objectIdSchema).max(100).optional(),
  studentIds:        z.array(objectIdSchema).max(200).optional(),
  parentVisible:     z.boolean().optional(),
  tags:              z.array(z.string().trim().min(1).max(40)).max(15).optional(),
  language:          z.enum(MATERIAL_LANGUAGES).optional(),
  difficultyLevel:   z.enum(DIFFICULTY_LEVELS).optional(),
  scheduledAt:       optionalDate,
  expectedUpdatedAt: optionalDate,
});

const publishMaterialSchema = z.strictObject({
  scheduledAt: optionalDate,
});

const categoriesUpdateSchema = z.strictObject({
  categories: z
    .array(z.string().trim().min(2, 'Category name must be at least 2 characters.').max(80))
    .min(1, 'At least one category must be configured.')
    .max(30, 'At most 30 categories are allowed.'),
});

const listMaterialsQuerySchema = z.object({
  search:            z.string().trim().max(120).optional(),
  subjectId:         objectIdSchema.optional(),
  courseId:          objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  batchId:           objectIdSchema.optional(),
  branchId:          objectIdSchema.optional(),
  category:          z.string().trim().max(80).optional(),
  materialType:      z.enum(Object.values(MATERIAL_TYPES)).optional(),
  language:          z.enum(MATERIAL_LANGUAGES).optional(),
  difficultyLevel:   z.enum(DIFFICULTY_LEVELS).optional(),
  chapterTitle:      z.string().trim().max(120).optional(),
  status:            z.enum(Object.values(MATERIAL_STATUS)).optional(),
  createdBy:         objectIdSchema.optional(),
  fromDate:          optionalDate,
  toDate:            optionalDate,
  page:              z.coerce.number().int().min(1).optional().default(1),
  limit:             z.coerce.number().int().min(1).max(100).optional().default(20),
  sortBy:            z.enum(['publishedAt', 'createdAt', 'title', 'chapterNumber']).optional().default('publishedAt'),
  sortOrder:         z.enum(['asc', 'desc']).optional().default('desc'),
});

const listLearningQuerySchema = z.object({
  subjectId: objectIdSchema.optional(),
  category:  z.string().trim().max(80).optional(),
  search:    z.string().trim().max(120).optional(),
  page:      z.coerce.number().int().min(1).optional().default(1),
  limit:     z.coerce.number().int().min(1).max(50).optional().default(20),
});

const offlineRevalidateSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        materialId: objectIdSchema,
        savedUpdatedAt: optionalDate,
      })
    )
    .max(100),
});

module.exports = {
  parse,
  materialIdParamSchema,
  subjectIdParamSchema,
  batchIdParamSchema,
  createMaterialSchema,
  updateMaterialSchema,
  publishMaterialSchema,
  categoriesUpdateSchema,
  listMaterialsQuerySchema,
  listLearningQuerySchema,
  offlineRevalidateSchema,
};
