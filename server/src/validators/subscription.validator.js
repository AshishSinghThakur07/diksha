// server/src/validators/subscription.validator.js
// Input validation for the subscription API. Bodies are STRICT and tiny: the client names at most a plan to
// request and a human reason. It can NEVER send a status, price, currency, entitlement, limit, institute or dates —
// those are decided on the server.

const { z } = require('zod');
const { SUBSCRIPTION_STATUS } = require('../subscription/constants');
const { parse, objectIdSchema } = require('./branch.validator');

const reason = () => z.string().trim().max(500, 'Reason cannot exceed 500 characters.');

const emptyBodySchema = z.strictObject({});
const reasonBodySchema = z.strictObject({ reason: reason().optional() });

// planId is only ever a REQUEST for a plan; whether it is allowed is decided server-side.
const planBodySchema = z.strictObject({ planId: objectIdSchema });
const planChangeBodySchema = z.strictObject({ planId: objectIdSchema, reason: reason().optional(), force: z.boolean().optional() });
const planChangeRequestBodySchema = z.strictObject({ planId: objectIdSchema, reason: reason().optional() });
const activateBodySchema = z.strictObject({ planId: objectIdSchema.optional(), reason: reason().optional() });
const cancelBodySchema = z.strictObject({ immediately: z.boolean().optional(), reason: reason().optional() });

const listSubscriptionsQuerySchema = z.object({
  status: z.enum(Object.values(SUBSCRIPTION_STATUS), 'Unknown subscription status.').optional(),
  planId: objectIdSchema.optional(),
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  page: z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit: z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

const unsubscribedQuerySchema = z.object({
  search: z.string().trim().max(100, 'Search text is too long.').optional(),
  page: z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit: z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

const eventsQuerySchema = z.object({
  page: z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit: z.coerce.number('Limit must be a number.').int().min(1).max(100).default(20),
});

module.exports = {
  parse,
  objectIdSchema,
  emptyBodySchema,
  reasonBodySchema,
  planBodySchema,
  planChangeBodySchema,
  planChangeRequestBodySchema,
  activateBodySchema,
  cancelBodySchema,
  listSubscriptionsQuerySchema,
  unsubscribedQuerySchema,
  eventsQuerySchema,
};
