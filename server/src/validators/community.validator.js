// server/src/validators/community.validator.js
// Strict Zod input & query validation for Batch Communities & Discussions (Module 20).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { COMMUNITY_STATUS } = require('../models/Community');
const { REACTION_TYPES } = require('../models/CommunityPost');
const { REPORT_REASONS, REPORT_TARGET_TYPES, REPORT_STATUS } = require('../models/CommunityReport');

const communitySettingsPatchSchema = z.strictObject({
  allowStudentPosts:   z.boolean().optional(),
  allowComments:       z.boolean().optional(),
  allowReplies:        z.boolean().optional(),
  allowReactions:      z.boolean().optional(),
  allowAttachments:    z.boolean().optional(),
  allowParentReadOnly: z.boolean().optional(),
  maxPinnedPosts:      z.coerce.number().int().min(1).max(10).optional(),
});

const updateCommunitySchema = z
  .strictObject({
    title:             z.string().trim().min(2).max(160).optional(),
    description:       z.string().trim().max(1000).optional(),
    guidelines:        z.string().trim().max(4000).optional(),
    pinnedGuidelines:  z.boolean().optional(),
    status:            z.enum([COMMUNITY_STATUS.ACTIVE, COMMUNITY_STATUS.LOCKED, COMMUNITY_STATUS.INACTIVE]).optional(),
    academicSessionId: z.union([objectIdSchema, z.null()]).optional(),
    settings:          communitySettingsPatchSchema.optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'Provide at least one community setting or rule field to update.');

const listCommunitiesQuerySchema = z.object({
  branchId: objectIdSchema.optional(),
  batchId:  objectIdSchema.optional(),
  status:   z.enum(Object.values(COMMUNITY_STATUS)).optional(),
  search:   z.string().trim().max(120).optional(),
  page:     z.coerce.number().int().min(1).optional().default(1),
  limit:    z.coerce.number().int().min(1).max(100).optional().default(20),
});

const createPostSchema = z.strictObject({
  title:           z.string().trim().max(200, 'Post title cannot exceed 200 characters.').optional().default(''),
  content:         z.string().trim().min(1, 'Post content cannot be empty.').max(8000, 'Post content cannot exceed 8000 characters.'),
  postType:        z.string().trim().min(2).max(80).optional().default('General Discussion'),
  isPinned:        z.boolean().optional().default(false),
  clientRequestId: z.string().trim().max(120).optional(),
});

const updatePostSchema = z
  .strictObject({
    title:             z.string().trim().max(200).optional(),
    content:           z.string().trim().min(1, 'Post content cannot be empty.').max(8000).optional(),
    postType:          z.string().trim().min(2).max(80).optional(),
    isPinned:          z.boolean().optional(),
    isLocked:          z.boolean().optional(),
    expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
  })
  .refine(
    (d) => Object.entries(d).some(([k, v]) => k !== 'expectedUpdatedAt' && v !== undefined),
    'Provide at least one post field to update.'
  );

const deleteContentSchema = z.strictObject({
  reason: z.string().trim().max(500).optional().default(''),
});

const feedQuerySchema = z.object({
  search:     z.string().trim().max(120).optional(),
  postType:   z.string().trim().max(80).optional(),
  authorId:   objectIdSchema.optional(),
  pinnedOnly: z.preprocess((v) => v === 'true' || v === true, z.boolean().optional()),
  page:       z.coerce.number().int().min(1).optional().default(1),
  limit:      z.coerce.number().int().min(1).max(50).optional().default(15),
});

const createCommentSchema = z.strictObject({
  content:         z.string().trim().min(1, 'Comment cannot be empty.').max(4000, 'Comment cannot exceed 4000 characters.'),
  parentCommentId: z.union([objectIdSchema, z.null()]).optional().default(null),
  clientRequestId: z.string().trim().max(120).optional(),
});

const updateCommentSchema = z.strictObject({
  content:           z.string().trim().min(1, 'Comment cannot be empty.').max(4000, 'Comment cannot exceed 4000 characters.'),
  expectedUpdatedAt: z.string().trim().datetime({ offset: true }).optional(),
});

const commentListQuerySchema = z.object({
  page:  z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const reactionUpsertSchema = z.strictObject({
  targetType:   z.enum(['post', 'comment']),
  targetId:     objectIdSchema,
  reactionType: z.enum(REACTION_TYPES),
});

const reactionDeleteQuerySchema = z.object({
  targetType: z.enum(['post', 'comment']),
  targetId:   objectIdSchema,
});

const createReportSchema = z.strictObject({
  targetType:  z.enum(REPORT_TARGET_TYPES),
  targetId:    objectIdSchema,
  reason:      z.enum(REPORT_REASONS),
  description: z.string().trim().max(1000).optional().default(''),
});

const moderationQueueQuerySchema = z.object({
  status: z.enum(Object.values(REPORT_STATUS)).optional(),
  page:   z.coerce.number().int().min(1).optional().default(1),
  limit:  z.coerce.number().int().min(1).max(50).optional().default(20),
});

const reviewReportSchema = z.strictObject({
  action:         z.enum(['dismiss', 'remove_content', 'warn_author', 'remove_and_warn']),
  resolutionNote: z.string().trim().max(500).optional().default(''),
});

module.exports = {
  parse,
  objectIdSchema,
  updateCommunitySchema,
  listCommunitiesQuerySchema,
  createPostSchema,
  updatePostSchema,
  deleteContentSchema,
  feedQuerySchema,
  createCommentSchema,
  updateCommentSchema,
  commentListQuerySchema,
  reactionUpsertSchema,
  reactionDeleteQuerySchema,
  createReportSchema,
  moderationQueueQuerySchema,
  reviewReportSchema,
};
