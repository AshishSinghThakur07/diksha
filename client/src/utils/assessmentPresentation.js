// client/src/utils/assessmentPresentation.js
// Pure Zod validation schemas, form transformers, and presentation metadata for Assessment Builder (Module 29).

import { z } from 'zod';

export const ASSESSMENT_TYPES = [
  'practice_test',
  'class_test',
  'unit_test',
  'mock_exam',
  'scheduled_exam',
  'online_assessment',
];

export const ASSESSMENT_TYPE_META = {
  practice_test:     { label: 'Practice Test', badge: 'neutral' },
  class_test:        { label: 'Class Test', badge: 'info' },
  unit_test:         { label: 'Unit Test', badge: 'info' },
  mock_exam:         { label: 'Mock Examination', badge: 'warning' },
  scheduled_exam:    { label: 'Scheduled Exam', badge: 'danger' },
  online_assessment: { label: 'Online Assessment', badge: 'success' },
};

export const ASSESSMENT_STATUS_META = {
  draft:     { label: 'Draft', badge: 'neutral' },
  scheduled: { label: 'Scheduled', badge: 'warning' },
  published: { label: 'Published', badge: 'info' },
  active:    { label: 'Active Now', badge: 'success' },
  closed:    { label: 'Closed', badge: 'danger' },
  archived:  { label: 'Archived', badge: 'neutral' },
};

export const NEGATIVE_POLICY_OPTIONS = [
  { value: 'use_question_default', label: 'Use Each Question Default' },
  { value: 'disabled', label: 'No Negative Marking (0)' },
  { value: 'custom_ratio', label: 'Custom Ratio of Question Marks' },
];

export const NAVIGATION_POLICY_OPTIONS = [
  { value: 'free', label: 'Free Navigation (Jump Anywhere)' },
  { value: 'sequential', label: 'Sequential (Lock Previous Questions)' },
];

export const REVIEW_POLICY_OPTIONS = [
  { value: 'allow_review_before_submit', label: 'Allow Review & Edits Before Submit' },
  { value: 'lock_reviewed', label: 'Lock Questions Once Reviewed' },
];

export const RESULT_RELEASE_OPTIONS = [
  { value: 'immediate', label: 'Immediate After Submission' },
  { value: 'after_close', label: 'After Examination Window Closes' },
  { value: 'manual', label: 'Manual Teacher/Admin Release' },
];

export const SUBMISSION_POLICY_OPTIONS = [
  { value: 'strict_auto_submit', label: 'Strict Auto-Submit on Timer End' },
  { value: 'grace_buffer', label: 'Allow Small Submission Grace Buffer' },
];

export const VISIBILITY_OPTIONS = [
  { value: 'batch_restricted', label: 'Assigned Batches Only' },
  { value: 'branch_wide', label: 'All Students in Selected Branch' },
  { value: 'institute_wide', label: 'All Students in Institute' },
];

export function toDateTimeLocalInput(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseCsvStrings(text = '') {
  return [...new Set(String(text || '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
}

export function parseChapterNumbers(text = '') {
  return [
    ...new Set(
      String(text || '')
        .split(/[\n,]/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 999)
    ),
  ];
}

export const assessmentFormSchema = z
  .object({
    title: z.string().trim().min(3, 'Title must be at least 3 characters').max(200),
    description: z.string().max(3000).optional().default(''),
    instructions: z.string().max(10000).optional().default(''),
    assessmentType: z.enum(ASSESSMENT_TYPES).default('class_test'),
    branchId: z.string().optional().default(''),
    academicSessionId: z.string().optional().default(''),
    courseId: z.string().optional().default(''),
    subjectId: z.string().optional().default(''),
    chaptersInput: z.string().max(300).optional().default(''),
    topicsInput: z.string().max(500).optional().default(''),
    batchIds: z.array(z.string()).optional().default([]),
    visibility: z.enum(['batch_restricted', 'branch_wide', 'institute_wide']).default('batch_restricted'),
    durationMinutes: z.coerce.number().int().min(1, 'Minimum 1 minute').max(1440, 'Maximum 24 hours'),
    lateStartGraceMinutes: z.coerce.number().int().min(0).max(180).default(0),
    startsAt: z.string().optional().default(''),
    endsAt: z.string().optional().default(''),
    scheduledPublishAt: z.string().optional().default(''),
    passingMarks: z.coerce.number().min(0).max(50000).default(0),
    negativeMarkingPolicy: z.enum(['use_question_default', 'disabled', 'custom_ratio']).default('use_question_default'),
    customNegativeRatio: z.coerce.number().min(0).max(1).default(0.25),
    maxAttempts: z.coerce.number().int().min(1).max(100).default(1),
    shuffleQuestions: z.boolean().default(false),
    shuffleOptions: z.boolean().default(false),
    navigationPolicy: z.enum(['free', 'sequential']).default('free'),
    reviewPolicy: z.enum(['allow_review_before_submit', 'lock_reviewed']).default('allow_review_before_submit'),
    resultReleasePolicy: z.enum(['immediate', 'after_close', 'manual']).default('immediate'),
    submissionPolicy: z.enum(['strict_auto_submit', 'grace_buffer']).default('strict_auto_submit'),
  })
  .superRefine((val, ctx) => {
    if (Number(val.lateStartGraceMinutes || 0) >= Number(val.durationMinutes || 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lateStartGraceMinutes'],
        message: 'Late start grace period must be strictly less than duration.',
      });
    }
    if (val.startsAt && val.endsAt) {
      const s = new Date(val.startsAt).getTime();
      const e = new Date(val.endsAt).getTime();
      if (!Number.isNaN(s) && !Number.isNaN(e) && e <= s) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['endsAt'],
          message: 'End date/time must be strictly after start date/time.',
        });
      }
    }
  });

export function buildAssessmentDefaults(assessment = null) {
  if (!assessment) {
    return {
      title: '',
      description: '',
      instructions: '',
      assessmentType: 'class_test',
      branchId: '',
      academicSessionId: '',
      courseId: '',
      subjectId: '',
      chaptersInput: '',
      topicsInput: '',
      batchIds: [],
      visibility: 'batch_restricted',
      durationMinutes: 60,
      lateStartGraceMinutes: 0,
      startsAt: '',
      endsAt: '',
      scheduledPublishAt: '',
      passingMarks: 0,
      negativeMarkingPolicy: 'use_question_default',
      customNegativeRatio: 0.25,
      maxAttempts: 1,
      shuffleQuestions: false,
      shuffleOptions: false,
      navigationPolicy: 'free',
      reviewPolicy: 'allow_review_before_submit',
      resultReleasePolicy: 'immediate',
      submissionPolicy: 'strict_auto_submit',
    };
  }

  return {
    title: assessment.title || '',
    description: assessment.description || '',
    instructions: assessment.instructions || '',
    assessmentType: assessment.assessmentType || 'class_test',
    branchId: assessment.branchId ? String(assessment.branchId) : '',
    academicSessionId: assessment.academicSessionId ? String(assessment.academicSessionId) : '',
    courseId: assessment.courseId ? String(assessment.courseId) : '',
    subjectId: assessment.subjectId ? String(assessment.subjectId) : '',
    chaptersInput: (assessment.chapterNumbers || []).join(', '),
    topicsInput: (assessment.topics || []).join(', '),
    batchIds: (assessment.batchIds || []).map(String),
    visibility: assessment.visibility || 'batch_restricted',
    durationMinutes: assessment.durationMinutes ?? 60,
    lateStartGraceMinutes: assessment.lateStartGraceMinutes ?? 0,
    startsAt: toDateTimeLocalInput(assessment.startsAt),
    endsAt: toDateTimeLocalInput(assessment.endsAt),
    scheduledPublishAt: toDateTimeLocalInput(assessment.scheduledPublishAt),
    passingMarks: assessment.passingMarks ?? 0,
    negativeMarkingPolicy: assessment.negativeMarkingPolicy || 'use_question_default',
    customNegativeRatio: assessment.customNegativeRatio ?? 0.25,
    maxAttempts: assessment.maxAttempts ?? 1,
    shuffleQuestions: Boolean(assessment.shuffleQuestions),
    shuffleOptions: Boolean(assessment.shuffleOptions),
    navigationPolicy: assessment.navigationPolicy || 'free',
    reviewPolicy: assessment.reviewPolicy || 'allow_review_before_submit',
    resultReleasePolicy: assessment.resultReleasePolicy || 'immediate',
    submissionPolicy: assessment.submissionPolicy || 'strict_auto_submit',
  };
}

export function buildAssessmentPayload(formValues, { isEdit = false, expectedUpdatedAt = null } = {}) {
  const payload = {
    title: String(formValues.title || '').trim(),
    description: String(formValues.description || '').trim(),
    instructions: String(formValues.instructions || '').trim(),
    assessmentType: formValues.assessmentType,
    branchId: formValues.branchId || null,
    academicSessionId: formValues.academicSessionId || null,
    courseId: formValues.courseId || null,
    subjectId: formValues.subjectId || null,
    chapterNumbers: parseChapterNumbers(formValues.chaptersInput),
    topics: parseCsvStrings(formValues.topicsInput),
    batchIds: Array.isArray(formValues.batchIds) ? formValues.batchIds.filter(Boolean) : [],
    visibility: formValues.visibility || 'batch_restricted',
    durationMinutes: Number(formValues.durationMinutes || 60),
    lateStartGraceMinutes: Number(formValues.lateStartGraceMinutes || 0),
    startsAt: formValues.startsAt ? new Date(formValues.startsAt).toISOString() : null,
    endsAt: formValues.endsAt ? new Date(formValues.endsAt).toISOString() : null,
    scheduledPublishAt: formValues.scheduledPublishAt ? new Date(formValues.scheduledPublishAt).toISOString() : null,
    passingMarks: Number(formValues.passingMarks || 0),
    negativeMarkingPolicy: formValues.negativeMarkingPolicy || 'use_question_default',
    customNegativeRatio: Number(formValues.customNegativeRatio ?? 0.25),
    maxAttempts: Number(formValues.maxAttempts || 1),
    shuffleQuestions: Boolean(formValues.shuffleQuestions),
    shuffleOptions: Boolean(formValues.shuffleOptions),
    navigationPolicy: formValues.navigationPolicy || 'free',
    reviewPolicy: formValues.reviewPolicy || 'allow_review_before_submit',
    resultReleasePolicy: formValues.resultReleasePolicy || 'immediate',
    submissionPolicy: formValues.submissionPolicy || 'strict_auto_submit',
  };

  if (isEdit && expectedUpdatedAt) {
    payload.expectedUpdatedAt = expectedUpdatedAt;
  }

  return payload;
}
