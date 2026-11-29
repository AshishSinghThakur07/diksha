// server/src/validators/fee.validator.js
// Strict Zod input validation schemas for Module 36 (Fee Management System).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const {
  FEE_COMPONENT_TYPES,
  FEE_FREQUENCIES,
  FEE_RECURRENCE_INTERVALS,
  LATE_FEE_TYPES,
} = require('../models/FeeStructure');

const safeText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or HTML markup.`);

const requiredSafeText = (min, max, label) =>
  safeText(max, label).refine((v) => v.length >= min, `${label} must be at least ${min} characters.`);

const optionalDateField = (label) =>
  z
    .union([z.string().trim(), z.date(), z.null()])
    .optional()
    .transform((v) => {
      if (v === '' || v === null || v === undefined) return null;
      return v instanceof Date ? v : new Date(v);
    })
    .refine((v) => v === null || !Number.isNaN(v.getTime()), `${label} must be a valid date.`);

const idParamSchema = z.strictObject({ id: objectIdSchema });
const studentIdParamSchema = z.strictObject({ studentId: objectIdSchema });

const feeComponentInputSchema = z.strictObject({
  componentType: z.enum(FEE_COMPONENT_TYPES),
  label: requiredSafeText(2, 120, 'Component label'),
  amountMinor: z.number().int('Component amount must be integer minor units.').min(0).max(1_000_000_000),
  isOptional: z.boolean().optional().default(false),
});

const lateFeePolicyInputSchema = z
  .strictObject({
    enabled: z.boolean().optional().default(false),
    feeType: z.enum(LATE_FEE_TYPES).optional().default('fixed'),
    amountMinor: z.number().int().min(0).max(100_000_000).optional().default(0),
    percentage: z.number().min(0).max(100).optional().default(0),
    graceDays: z.number().int().min(0).max(90).optional().default(0),
  })
  .optional()
  .default({ enabled: false, feeType: 'fixed', amountMinor: 0, percentage: 0, graceDays: 0 });

const installmentConfigInputSchema = z
  .strictObject({
    enabled: z.boolean().optional().default(false),
    installmentsCount: z.number().int().min(1).max(60).optional().default(1),
    intervalDays: z.number().int().min(1).max(365).optional().default(30),
    firstDueDate: optionalDateField('First due date'),
    lateFeePolicy: lateFeePolicyInputSchema,
  })
  .optional();

const feeStructureBaseObject = {
  branchId: z.union([objectIdSchema, z.null()]).optional(),
  academicSessionId: objectIdSchema,
  name: requiredSafeText(2, 160, 'Fee structure name'),
  structureCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9](?:[A-Z0-9_-]{0,30}[A-Z0-9])?$/, 'Structure code must use A-Z, 0-9, hyphens or underscores (2-32 chars).'),
  description: safeText(1000, 'Description').optional().default(''),
  applicableCourseIds: z.array(objectIdSchema).max(100).optional().default([]),
  applicableBatchIds: z.array(objectIdSchema).max(200).optional().default([]),
  frequency: z.enum(FEE_FREQUENCIES).optional().default('one_time'),
  recurrenceInterval: z.union([z.enum(FEE_RECURRENCE_INTERVALS), z.null()]).optional().default(null),
  components: z.array(feeComponentInputSchema).min(1, 'At least one fee component is required.').max(30),
  defaultDueDate: optionalDateField('Default due date'),
  installmentConfig: installmentConfigInputSchema,
  status: z.enum(['draft', 'active']).optional(),
};

const validateFrequencyConsistency = (data, ctx) => {
  if (data.frequency === 'recurring' && !data.recurrenceInterval) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['recurrenceInterval'],
      message: 'Recurrence interval is required when frequency is recurring.',
    });
  }
  if (data.frequency === 'one_time' && data.recurrenceInterval) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['recurrenceInterval'],
      message: 'Recurrence interval must be null for one-time fee structures.',
    });
  }
};

const createFeeStructureSchema = z
  .strictObject(feeStructureBaseObject)
  .superRefine(validateFrequencyConsistency);

const updateFeeStructureSchema = z
  .strictObject({
    branchId: z.union([objectIdSchema, z.null()]).optional(),
    academicSessionId: objectIdSchema.optional(),
    name: feeStructureBaseObject.name.optional(),
    description: safeText(1000, 'Description').optional(),
    applicableCourseIds: z.array(objectIdSchema).max(100).optional(),
    applicableBatchIds: z.array(objectIdSchema).max(200).optional(),
    frequency: z.enum(FEE_FREQUENCIES).optional(),
    recurrenceInterval: z.union([z.enum(FEE_RECURRENCE_INTERVALS), z.null()]).optional(),
    components: z.array(feeComponentInputSchema).min(1).max(30).optional(),
    defaultDueDate: optionalDateField('Default due date'),
    installmentConfig: installmentConfigInputSchema,
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one field to update.');

const listFeeStructuresQuerySchema = z.strictObject({
  branchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  status: z.enum(['draft', 'active', 'inactive', 'archived']).optional(),
  frequency: z.enum(FEE_FREQUENCIES).optional(),
  search: safeText(80, 'Search').optional(),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const customInstallmentInputSchema = z.strictObject({
  label: safeText(120, 'Installment label').optional().default('Installment'),
  amountMinor: z.number().int().min(1).max(1_000_000_000),
  dueDate: optionalDateField('Due date').refine((v) => v !== null, 'Due date is required.'),
});

const assignStudentFeeSchema = z.strictObject({
  feeStructureId: objectIdSchema,
  studentId: objectIdSchema,
  academicSessionId: objectIdSchema.optional(),
  batchId: z.union([objectIdSchema, z.null()]).optional(),
  includeOptionalComponents: z.boolean().optional().default(false),
  optionalComponentIds: z.array(objectIdSchema).max(30).optional().default([]),
  customInstallments: z.array(customInstallmentInputSchema).min(1).max(60).optional(),
  notes: safeText(1000, 'Notes').optional().default(''),
});

const bulkFeeScopeSchema = z
  .strictObject({
    feeStructureId: objectIdSchema,
    academicSessionId: objectIdSchema.optional(),
    batchId: objectIdSchema.optional(),
    studentIds: z.array(objectIdSchema).max(500).optional().default([]),
    includeOptionalComponents: z.boolean().optional().default(false),
    optionalComponentIds: z.array(objectIdSchema).max(30).optional().default([]),
    notes: safeText(1000, 'Notes').optional().default(''),
  })
  .refine((d) => Boolean(d.batchId) || (Array.isArray(d.studentIds) && d.studentIds.length > 0), {
    message: 'Provide a batchId or at least one studentId.',
  });

const listStudentFeesQuerySchema = z.strictObject({
  branchId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  batchId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  feeStructureId: objectIdSchema.optional(),
  status: z.enum(['pending', 'partially_paid', 'paid', 'overdue', 'waived', 'cancelled', 'archived']).optional(),
  search: safeText(80, 'Search').optional(),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const updateStudentFeeMetadataSchema = z
  .strictObject({
    notes: safeText(1000, 'Notes').optional(),
    batchId: z.union([objectIdSchema, z.null()]).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, 'Provide at least one permitted field to update.');

const cancelStudentFeeSchema = z.strictObject({
  reason: requiredSafeText(5, 500, 'Cancellation reason'),
});

const listInstallmentsQuerySchema = z.strictObject({
  branchId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  studentFeeId: objectIdSchema.optional(),
  status: z.enum(['pending', 'partially_paid', 'paid', 'overdue', 'waived', 'cancelled']).optional(),
  dueBefore: optionalDateField('dueBefore'),
  dueAfter: optionalDateField('dueAfter'),
  days: z.coerce.number().int().min(1).max(365).optional().default(30),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

const replaceInstallmentsSchema = z.strictObject({
  installments: z.array(customInstallmentInputSchema).min(1).max(60),
});

const updateInstallmentDueDateSchema = z.strictObject({
  dueDate: optionalDateField('Due date').refine((v) => v !== null, 'Due date is required.'),
});

const CONCESSION_TYPES = [
  'concession_fixed',
  'concession_percentage',
  'scholarship',
  'discount',
  'special_adjustment',
];

const requestConcessionSchema = z
  .strictObject({
    adjustmentType: z.enum(CONCESSION_TYPES),
    amountMinor: z.number().int().min(1).max(1_000_000_000).optional(),
    percentage: z.number().min(0.01).max(100).optional(),
    reason: requiredSafeText(3, 500, 'Concession reason'),
  })
  .superRefine((d, ctx) => {
    if (d.adjustmentType === 'concession_percentage') {
      if (d.percentage === undefined || d.percentage === null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['percentage'],
          message: 'Percentage is required for percentage-based concessions.',
        });
      }
    } else if (d.amountMinor === undefined || d.amountMinor === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amountMinor'],
        message: 'Fixed integer amountMinor is required for this adjustment type.',
      });
    }
  });

const decisionReasonSchema = z.strictObject({
  reason: safeText(500, 'Reason').optional().default(''),
});

const rejectAdjustmentSchema = z.strictObject({
  reason: requiredSafeText(3, 500, 'Rejection reason'),
});

const waiveLateFeeSchema = z.strictObject({
  amountMinor: z.number().int().min(1).max(100_000_000).optional(),
  reason: requiredSafeText(3, 500, 'Waiver reason'),
});

const listAdjustmentsQuerySchema = z.strictObject({
  branchId: objectIdSchema.optional(),
  studentFeeId: objectIdSchema.optional(),
  studentId: objectIdSchema.optional(),
  approvalStatus: z.enum(['pending', 'approved', 'rejected', 'applied']).optional(),
  adjustmentType: z
    .enum([...CONCESSION_TYPES, 'late_fee', 'late_fee_waiver'])
    .optional(),
  page: z.coerce.number().int().min(1).max(500).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

module.exports = {
  parse,
  objectIdSchema,
  safeText,
  requiredSafeText,
  optionalDateField,
  idParamSchema,
  studentIdParamSchema,
  createFeeStructureSchema,
  updateFeeStructureSchema,
  listFeeStructuresQuerySchema,
  customInstallmentInputSchema,
  assignStudentFeeSchema,
  bulkFeeScopeSchema,
  listStudentFeesQuerySchema,
  updateStudentFeeMetadataSchema,
  cancelStudentFeeSchema,
  listInstallmentsQuerySchema,
  replaceInstallmentsSchema,
  updateInstallmentDueDateSchema,
  requestConcessionSchema,
  decisionReasonSchema,
  rejectAdjustmentSchema,
  waiveLateFeeSchema,
  listAdjustmentsQuerySchema,
};
