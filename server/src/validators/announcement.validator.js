// server/src/validators/announcement.validator.js
// Strict Zod input & query validation for Announcements Management (Module 19).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  ANNOUNCEMENT_STATUS,
  ANNOUNCEMENT_PRIORITY,
  AUDIENCE_TYPE,
} = require('../models/Announcement');
const { ROLES } = require('../authorization/roles');

const ALLOWED_TARGET_ROLES = Object.freeze(
  Object.values(ROLES).filter((r) => r !== ROLES.SUPER_ADMIN)
);

const optionalIsoDate = (label) =>
  z.preprocess(
    (v) => (v === '' ? null : v),
    z.union([
      z.null(),
      z.string().trim().refine((s) => !Number.isNaN(new Date(s).getTime()), `${label} must be a valid ISO date/time.`),
    ])
  );

const validateAudienceAndDates = (data, ctx, { partial = false } = {}) => {
  if (!partial || data.audienceType !== undefined) {
    if (data.audienceType === AUDIENCE_TYPE.ROLES && (!data.targetRoles || !data.targetRoles.length)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetRoles'], message: 'Select at least one target role.' });
    }
    if (data.audienceType === AUDIENCE_TYPE.BATCHES && (!data.targetBatchIds || !data.targetBatchIds.length)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetBatchIds'], message: 'Select at least one target batch.' });
    }
    if (data.audienceType === AUDIENCE_TYPE.INDIVIDUAL && (!data.targetUserIds || !data.targetUserIds.length)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['targetUserIds'], message: 'Select at least one target recipient.' });
    }
    if (data.audienceType === AUDIENCE_TYPE.ACADEMIC_SESSION && !data.academicSessionId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['academicSessionId'], message: 'Select an academic session.' });
    }
  }

  if (data.action === 'schedule' && !data.scheduledAt) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['scheduledAt'], message: 'Scheduled time is required to schedule an announcement.' });
  }

  if (data.scheduledAt && data.expiresAt) {
    if (new Date(data.expiresAt).getTime() <= new Date(data.scheduledAt).getTime()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['expiresAt'], message: 'Expiry date must be later than scheduled date.' });
    }
  }
};

const createAnnouncementSchema = z
  .strictObject({
    title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(200, 'Title cannot exceed 200 characters.'),
    description: z.string().trim().max(600, 'Description cannot exceed 600 characters.').optional().default(''),
    content: z.string().trim().min(3, 'Content must be at least 3 characters.').max(10000, 'Content cannot exceed 10000 characters.'),
    category: z.string().trim().min(2, 'Category is required.').max(80).optional().default('General Notice'),
    priority: z.enum(Object.values(ANNOUNCEMENT_PRIORITY)).optional().default(ANNOUNCEMENT_PRIORITY.NORMAL),
    audienceType: z.enum(Object.values(AUDIENCE_TYPE)).optional().default(AUDIENCE_TYPE.INSTITUTE),
    targetRoles: z.array(z.enum(ALLOWED_TARGET_ROLES)).max(10).optional().default([]),
    targetBatchIds: z.array(objectIdSchema).max(100).optional().default([]),
    targetUserIds: z.array(objectIdSchema).max(200).optional().default([]),
    academicSessionId: z.union([objectIdSchema, z.null()]).optional().default(null),
    branchId: z.union([objectIdSchema, z.null()]).optional().default(null),
    isPinned: z.boolean().optional().default(false),
    requiresAcknowledgement: z.boolean().optional().default(false),
    action: z.enum(['draft', 'publish', 'schedule']).optional().default('draft'),
    scheduledAt: optionalIsoDate('Scheduled publish date').optional().default(null),
    expiresAt: optionalIsoDate('Expiry date').optional().default(null),
  })
  .superRefine((data, ctx) => validateAudienceAndDates(data, ctx, { partial: false }));

const updateAnnouncementSchema = z
  .strictObject({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(600).optional(),
    content: z.string().trim().min(3).max(10000).optional(),
    category: z.string().trim().min(2).max(80).optional(),
    priority: z.enum(Object.values(ANNOUNCEMENT_PRIORITY)).optional(),
    audienceType: z.enum(Object.values(AUDIENCE_TYPE)).optional(),
    targetRoles: z.array(z.enum(ALLOWED_TARGET_ROLES)).max(10).optional(),
    targetBatchIds: z.array(objectIdSchema).max(100).optional(),
    targetUserIds: z.array(objectIdSchema).max(200).optional(),
    academicSessionId: z.union([objectIdSchema, z.null()]).optional(),
    branchId: z.union([objectIdSchema, z.null()]).optional(),
    isPinned: z.boolean().optional(),
    requiresAcknowledgement: z.boolean().optional(),
    scheduledAt: optionalIsoDate('Scheduled publish date').optional(),
    expiresAt: optionalIsoDate('Expiry date').optional(),
    expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .refine(
    (d) => Object.entries(d).some(([k, v]) => k !== 'expectedUpdatedAt' && k !== 'note' && v !== undefined),
    'Provide at least one announcement field to update.'
  )
  .superRefine((data, ctx) => validateAudienceAndDates(data, ctx, { partial: true }));

const publishActionSchema = z.strictObject({
  scheduledAt: optionalIsoDate('Scheduled publish date').optional(),
  expiresAt: optionalIsoDate('Expiry date').optional(),
  note: z.string().trim().max(300).optional(),
});

const listAnnouncementsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  priority: z.enum(Object.values(ANNOUNCEMENT_PRIORITY)).optional(),
  status: z.enum(Object.values(ANNOUNCEMENT_STATUS)).optional(),
  audienceType: z.enum(Object.values(AUDIENCE_TYPE)).optional(),
  batchId: objectIdSchema.optional(),
  unreadOnly: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  includeArchived: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  startDate: optionalIsoDate('Start date').optional(),
  endDate: optionalIsoDate('End date').optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

module.exports = {
  parse,
  objectIdSchema,
  ALLOWED_TARGET_ROLES,
  createAnnouncementSchema,
  updateAnnouncementSchema,
  publishActionSchema,
  listAnnouncementsQuerySchema,
};
