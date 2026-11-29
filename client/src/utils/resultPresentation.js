// client/src/utils/resultPresentation.js
// Zod schemas, status metadata & presentation helpers for Result Management System (Module 33).

import { z } from 'zod';

export const RESULT_STATUS_META = Object.freeze({
  draft:          { label: 'Draft', variant: 'secondary' },
  pending_review: { label: 'Pending Review', variant: 'warning' },
  finalized:      { label: 'Finalized', variant: 'primary' },
  published:      { label: 'Published', variant: 'success' },
  corrected:      { label: 'Corrected', variant: 'warning' },
  archived:       { label: 'Archived', variant: 'secondary' },
});

export const RESULT_SOURCE_META = Object.freeze({
  assessment:        { label: 'Assessment', variant: 'primary' },
  quiz:              { label: 'Quiz', variant: 'secondary' },
  consolidated_term: { label: 'Term Scorecard', variant: 'success' },
});

export const ROUNDING_MODE_OPTIONS = [
  { value: 'half_up', label: 'Half Up (Standard)' },
  { value: 'floor',   label: 'Round Down (Floor)' },
  { value: 'ceil',    label: 'Round Up (Ceil)' },
];

export const consolidateFormSchema = z
  .object({
    mode: z.enum(['assessment', 'quiz', 'term']),
    assessmentId: z.string().optional().default(''),
    quizId: z.string().optional().default(''),
    batchId: z.string().optional().default(''),
    termCode: z.string().max(60).optional().default(''),
    title: z.string().max(200).optional().default(''),
    assessmentIds: z.array(z.string()).optional().default([]),
    quizIds: z.array(z.string()).optional().default([]),
    passPercentage: z.coerce.number().min(0).max(100).default(40),
    roundingMode: z.enum(['half_up', 'floor', 'ceil']).default('half_up'),
    roundDecimals: z.coerce.number().int().min(0).max(4).default(2),
    rankEnabled: z.boolean().default(false),
    allowProvisional: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    if (d.mode === 'assessment' && !d.assessmentId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['assessmentId'], message: 'Select an assessment.' });
    }
    if (d.mode === 'quiz' && !d.quizId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['quizId'], message: 'Select a quiz.' });
    }
    if (d.mode === 'term') {
      if (!d.batchId) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['batchId'], message: 'Select a batch.' });
      }
      if ((d.assessmentIds?.length || 0) + (d.quizIds?.length || 0) === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['assessmentIds'],
          message: 'Select at least one assessment or quiz for term consolidation.',
        });
      }
    }
  });

export const correctionFormSchema = z.object({
  obtainedMarks: z.coerce.number().min(-50000).max(50000),
  teacherFeedback: z.string().max(2000).optional().default(''),
  rankEnabled: z.boolean().optional(),
  reason: z.string().trim().min(5, 'Audit reason must be at least 5 characters.').max(1000),
});

export const formatScorePair = (obtained, max) => {
  const ob = Number(obtained ?? 0);
  const mx = Number(max ?? 0);
  return `${Number.isFinite(ob) ? ob : 0} / ${Number.isFinite(mx) ? mx : 0}`;
};

export const formatPercentage = (pct) => {
  const n = Number(pct);
  return Number.isFinite(n) ? `${n.toFixed(2).replace(/\.00$/, '')}%` : '0%';
};
