// server/src/validators/academicSession.validator.js
// Input validation for the Academic Session API (zod). The SERVER is the authority: the client mirrors
// these rules for UX only.
//
// Body schemas are STRICT: unknown keys (instituteId, sessionCode on an update, status, isCurrent,
// archivedAt, createdBy, …) are rejected by name, never silently ignored — the mass-assignment defence.
// Query schemas strip unknown keys instead.

const { z } = require('zod');
const { SESSION_STATUS, SESSION_CODE_REGEX } = require('../models/AcademicSession');
const { parse, objectIdSchema } = require('./branch.validator');

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const MSG = {
  name: 'Session name is required (up to 100 characters).',
  sessionCode: 'Session code may contain letters, digits, spaces, hyphens, dots and slashes (2-30 characters).',
  status: `Status must be one of: ${Object.values(SESSION_STATUS).join(', ')}.`,
};

const text = (max, label) => z.string().trim().max(max, `${label} cannot exceed ${max} characters.`);

/** "2025-06-01" → Date at 00:00 UTC; anything else (other formats, impossible dates) is refused. */
const dateOnly = (label) =>
  z.string().trim()
    .refine((v) => {
      if (!DATE_ONLY.test(v)) return false;
      const d = new Date(`${v}T00:00:00.000Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
    }, `${label} must be a valid date (YYYY-MM-DD).`)
    .transform((v) => new Date(`${v}T00:00:00.000Z`));

const nameField = () => z.string().trim().min(1, MSG.name).max(100, MSG.name);
const sessionCodeField = () =>
  z.string().trim().min(2, MSG.sessionCode).max(30, MSG.sessionCode).refine((v) => SESSION_CODE_REGEX.test(v), MSG.sessionCode);

const hasAnyValue = (obj) => Object.values(obj).some((v) => v !== undefined);

// CREATE. The client names the session, its code, its dates and (optionally) a branch — a claim, resolved
// inside the caller's scope by the service. Everything else (institute, status, isCurrent, archivedAt,
// audit fields) is the server's.
const createSessionSchema = z
  .strictObject({
    branchId:    objectIdSchema.nullable().optional(), // omitted/null = institute-wide (the default)
    name:        nameField(),
    sessionCode: sessionCodeField(),
    description: text(500, 'Description').optional(),
    startDate:   dateOnly('Start date'),
    endDate:     dateOnly('End date'),
  })
  .refine((v) => v.endDate >= v.startDate, { message: 'End date cannot be before the start date.', path: ['endDate'] });

// UPDATE. Only descriptive fields — never status, sessionCode, branchId or isCurrent, which change only
// through their own dedicated operations.
const updateSessionSchema = z
  .strictObject({
    name:        nameField().optional(),
    description: text(500, 'Description').optional(),
    startDate:   dateOnly('Start date').optional(),
    endDate:     dateOnly('End date').optional(),
  })
  .refine(hasAnyValue, 'Provide at least one field to update.');

// A status change names the target only; the reason is optional and meant for the institute's own records.
const changeStatusSchema = z.strictObject({
  status: z.enum(Object.values(SESSION_STATUS), MSG.status),
  reason: text(200, 'Reason').optional(),
});

const archiveSchema = z.strictObject({ reason: text(200, 'Reason').optional() });

// ─── List query (stray parameters are stripped) ───────────────────────────────
const SORTS = ['-startDate', 'startDate', 'name', '-name', 'sessionCode', '-sessionCode'];

const listQuerySchema = z.object({
  status: z.enum(Object.values(SESSION_STATUS), MSG.status).optional(),
  branch: objectIdSchema.optional(),
  current: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(100).optional(),
  sort:   z.enum(SORTS, 'Unsupported sort order.').default('-startDate'),
  page:   z.coerce.number('Page must be a number.').int().min(1).max(100000).default(1),
  limit:  z.coerce.number('Limit must be a number.').int().min(1).max(50).default(20),
});

module.exports = {
  parse,
  SORTS,
  createSessionSchema,
  updateSessionSchema,
  changeStatusSchema,
  archiveSchema,
  listQuerySchema,
  objectIdSchema,
  dateOnly,
};
