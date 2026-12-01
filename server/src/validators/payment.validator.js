// server/src/validators/payment.validator.js
// Strict Zod input validation schemas for Module 37 (Payment Records System).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const { sanitizePlainText, DANGEROUS_HTML_PATTERN } = require('./questionBank.validator');
const { PAYMENT_METHODS, PAYMENT_STATUSES } = require('../models/Payment');
const { REFUND_METHODS } = require('../models/PaymentRefund');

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

const allocationItemSchema = z.strictObject({
  installmentId: objectIdSchema,
  amountMinor: z.number().int('Allocation amount must be integer minor units.').min(1).max(1_000_000_000),
});

const recordPaymentSchema = z
  .strictObject({
    studentId: objectIdSchema,
    studentFeeId: objectIdSchema,
    amountMinor: z.number().int('Payment amount must be integer minor units.').min(1).max(1_000_000_000),
    paymentMethod: z.enum(PAYMENT_METHODS),
    receivedAt: optionalDateField('Payment date'),
    referenceNumber: safeText(80, 'Reference number').optional().default(''),
    remarks: safeText(500, 'Remarks').optional().default(''),
    internalNotes: safeText(1000, 'Internal notes').optional().default(''),
    allocations: z.array(allocationItemSchema).min(1).max(60).optional(),
    idempotencyKey: safeText(180, 'Idempotency key').optional(),
  })
  .superRefine((d, ctx) => {
    if (['upi', 'bank_transfer', 'cheque'].includes(d.paymentMethod) && !d.referenceNumber) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['referenceNumber'],
        message: 'Transaction or cheque reference number is required for UPI, bank transfer, and cheque payments.',
      });
    }
    if (Array.isArray(d.allocations)) {
      const seen = new Set();
      let sum = 0;
      for (const item of d.allocations) {
        if (seen.has(item.installmentId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['allocations'],
            message: 'Duplicate installmentId in manual allocation list.',
          });
          break;
        }
        seen.add(item.installmentId);
        sum += item.amountMinor;
      }
      if (sum !== d.amountMinor) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['allocations'],
          message: `Sum of allocations (${sum}) must exactly equal amountMinor (${d.amountMinor}).`,
        });
      }
    }
  });

const listPaymentsQuerySchema = z
  .strictObject({
    branchId: objectIdSchema.optional(),
    studentId: objectIdSchema.optional(),
    studentFeeId: objectIdSchema.optional(),
    batchId: objectIdSchema.optional(),
    academicSessionId: objectIdSchema.optional(),
    collectedBy: objectIdSchema.optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    status: z.enum(Object.values(PAYMENT_STATUSES)).optional(),
    receiptNumber: safeText(48, 'Receipt number').optional(),
    dateFrom: optionalDateField('dateFrom'),
    dateTo: optionalDateField('dateTo'),
    minAmountMinor: z.coerce.number().int().min(0).optional(),
    maxAmountMinor: z.coerce.number().int().min(0).optional(),
    search: safeText(80, 'Search').optional(),
    page: z.coerce.number().int().min(1).max(500).optional().default(1),
    limit: z.coerce.number().int().min(1).max(100).optional().default(20),
    format: z.enum(['csv', 'json']).optional(),
  })
  .superRefine((d, ctx) => {
    if (d.dateFrom && d.dateTo && new Date(d.dateTo) < new Date(d.dateFrom)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dateTo'],
        message: 'dateTo must be on or after dateFrom.',
      });
    }
    if (d.minAmountMinor !== undefined && d.maxAmountMinor !== undefined && d.maxAmountMinor < d.minAmountMinor) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['maxAmountMinor'],
        message: 'maxAmountMinor cannot be less than minAmountMinor.',
      });
    }
  });

const rejectOrReverseReasonSchema = z.strictObject({
  reason: requiredSafeText(5, 500, 'Reason'),
});

const confirmPaymentSchema = z.strictObject({
  remarks: safeText(500, 'Verification remarks').optional().default(''),
});

const requestCorrectionSchema = z
  .strictObject({
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    referenceNumber: safeText(80, 'Reference number').optional(),
    receivedAt: optionalDateField('Payment date'),
    remarks: safeText(500, 'Remarks').optional(),
    reason: requiredSafeText(5, 500, 'Correction reason'),
  })
  .refine(
    (d) =>
      d.paymentMethod !== undefined ||
      d.referenceNumber !== undefined ||
      d.receivedAt !== null ||
      d.remarks !== undefined,
    'Specify at least one field to correct.'
  );

const requestRefundSchema = z.strictObject({
  amountMinor: z.number().int('Refund amount must be integer minor units.').min(1).max(1_000_000_000),
  refundMethod: z.enum(REFUND_METHODS).optional().default('bank_transfer'),
  reason: requiredSafeText(5, 500, 'Refund reason'),
  idempotencyKey: safeText(180, 'Idempotency key').optional(),
});

const processRefundSchema = z.strictObject({
  refundReference: requiredSafeText(2, 100, 'Refund reference'),
  refundedAt: optionalDateField('Refund date'),
});

module.exports = {
  parse,
  objectIdSchema,
  safeText,
  requiredSafeText,
  idParamSchema,
  studentIdParamSchema,
  recordPaymentSchema,
  listPaymentsQuerySchema,
  rejectOrReverseReasonSchema,
  confirmPaymentSchema,
  requestCorrectionSchema,
  requestRefundSchema,
  processRefundSchema,
};
