// server/src/validators/notification.validator.js
// Strict Zod schemas for Notification Management System (Module 25).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  NOTIFICATION_CATEGORY,
  NOTIFICATION_PRIORITY,
  NOTIFICATION_CHANNEL,
} = require('../models/Notification');

const notificationIdParamSchema = z.strictObject({ id: objectIdSchema });

const listNotificationsQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  unreadOnly: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === 'true'),
  category: z.enum(Object.values(NOTIFICATION_CATEGORY)).optional(),
  priority: z.enum(Object.values(NOTIFICATION_PRIORITY)).optional(),
  archived: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === 'true'),
});

const timeStringSchema = z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be in HH:mm 24-hour format');

const updatePreferencesBodySchema = z.strictObject({
  channels: z.strictObject({
    inApp: z.boolean().optional(),
    push:  z.boolean().optional(),
    email: z.boolean().optional(),
  }).optional(),
  categories: z.strictObject({
    announcement:   z.boolean().optional(),
    assignment:     z.boolean().optional(),
    assessment:     z.boolean().optional(),
    study_material: z.boolean().optional(),
    attendance:     z.boolean().optional(),
    system:         z.boolean().optional(),
  }).optional(),
  quietHours: z.strictObject({
    enabled:  z.boolean().optional(),
    start:    timeStringSchema.optional(),
    end:      timeStringSchema.optional(),
    timezone: z.string().trim().max(100).optional(),
  }).optional(),
});

const pushSubscriptionBodySchema = z.strictObject({
  endpoint: z.string().trim().url().max(1000),
  keys: z.strictObject({
    p256dh: z.string().trim().min(10).max(300),
    auth:   z.string().trim().min(5).max(150),
  }),
  userAgent: z.string().trim().max(300).optional().default(''),
});

const unsubscribePushBodySchema = z.strictObject({
  endpoint: z.string().trim().min(1).max(1000),
});

const sendNotificationBodySchema = z.strictObject({
  recipientUserIds: z.array(objectIdSchema).min(1, 'At least one recipient user ID is required').max(500),
  category: z.enum(Object.values(NOTIFICATION_CATEGORY)).optional().default(NOTIFICATION_CATEGORY.SYSTEM),
  title: z.string().trim().min(1, 'Title is required').max(200),
  message: z.string().trim().min(1, 'Message is required').max(2000),
  priority: z.enum(Object.values(NOTIFICATION_PRIORITY)).optional().default(NOTIFICATION_PRIORITY.NORMAL),
  link: z.union([z.string().trim().max(500), z.null(), z.literal('')]).optional().transform((v) => v || null),
  metadata: z.record(z.any()).optional().default({}),
  channels: z.array(z.enum(Object.values(NOTIFICATION_CHANNEL))).optional().default([NOTIFICATION_CHANNEL.IN_APP]),
  clientRequestId: z.union([z.string().trim().max(120), z.null(), z.literal('')]).optional().transform((v) => v || null),
});

module.exports = {
  parse,
  notificationIdParamSchema,
  listNotificationsQuerySchema,
  updatePreferencesBodySchema,
  pushSubscriptionBodySchema,
  unsubscribePushBodySchema,
  sendNotificationBodySchema,
};
