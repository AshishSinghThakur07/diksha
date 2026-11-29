// client/src/utils/quizPresentation.js
// Pure Zod validation schemas, form transformers, and presentation metadata for Quiz System (Module 32).

import { z } from 'zod';

export const QUIZ_TYPES = [
  'practice',
  'topic_revision',
  'chapter',
  'batch',
  'timed',
  'untimed',
  'teacher_assigned',
  'self_practice',
];

export const TEACHER_QUIZ_TYPES = QUIZ_TYPES.filter((t) => t !== 'self_practice');

export const QUIZ_TYPE_META = {
  practice:         { label: 'Practice Quiz', badge: 'info' },
  topic_revision:   { label: 'Topic Revision', badge: 'info' },
  chapter:          { label: 'Chapter Quiz', badge: 'neutral' },
  batch:            { label: 'Batch Quiz', badge: 'warning' },
  timed:            { label: 'Timed Drill', badge: 'danger' },
  untimed:          { label: 'Untimed Check', badge: 'success' },
  teacher_assigned: { label: 'Assigned Quiz', badge: 'info' },
  self_practice:    { label: 'Self-Practice', badge: 'success' },
};

export const QUIZ_STATUS_META = {
  draft:     { label: 'Draft', badge: 'neutral' },
  scheduled: { label: 'Scheduled', badge: 'warning' },
  published: { label: 'Published', badge: 'info' },
  active:    { label: 'Active', badge: 'success' },
  closed:    { label: 'Closed', badge: 'danger' },
  archived:  { label: 'Archived', badge: 'neutral' },
};

export const QUIZ_SCORING_OPTIONS = [
  { value: 'no_negative', label: 'No Negative Marking (0)' },
  { value: 'standard', label: 'Standard (Use Question Defaults)' },
  { value: 'custom_ratio', label: 'Custom Negative Ratio' },
];

export const QUIZ_RESULT_VISIBILITY_OPTIONS = [
  { value: 'immediate_with_explanations', label: 'Immediate Score & Explanations' },
  { value: 'immediate_score_only', label: 'Immediate Score Only' },
  { value: 'after_submit', label: 'Show Review After Submit' },
  { value: 'after_close', label: 'Release After Window Closes' },
  { value: 'hidden', label: 'Hidden (Teacher Only)' },
];

export const QUIZ_VISIBILITY_OPTIONS = [
  { value: 'batch_restricted', label: 'Assigned Batches Only' },
  { value: 'branch_wide', label: 'Selected Branch Students' },
  { value: 'institute_wide', label: 'All Institute Students' },
];

export const ELIGIBILITY_BADGE_META = {
  ELIGIBLE:              { label: 'Ready to Start', badge: 'success' },
  RESUME_ACTIVE:         { label: 'Resume In Progress', badge: 'warning' },
  QUIZ_NOT_STARTED:      { label: 'Upcoming', badge: 'info' },
  QUIZ_CLOSED:           { label: 'Closed', badge: 'neutral' },
  ATTEMPT_LIMIT_REACHED: { label: 'Max Attempts Used', badge: 'danger' },
};

export function toDateTimeLocal(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatQuizDuration(minutes) {
  if (!minutes) return 'Untimed';
  return `${minutes} min`;
}

export function formatQuizCountdown(seconds) {
  if (seconds === null || seconds === undefined) return 'Untimed';
  const safe = Math.max(0, Math.floor(Number(seconds) || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export const quizBuilderSchema = z
  .object({
    title: z.string().trim().min(3, 'Quiz title must be at least 3 characters.').max(200),
    description: z.string().max(3000).optional().default(''),
    instructions: z.string().max(5000).optional().default(''),
    quizType: z.enum(TEACHER_QUIZ_TYPES).default('practice'),
    subjectId: z.string().optional().default(''),
    visibility: z.enum(['batch_restricted', 'branch_wide', 'institute_wide']).default('batch_restricted'),
    batchIds: z.array(z.string()).optional().default([]),
    durationMinutes: z.union([z.coerce.number().int().min(1).max(360), z.literal(''), z.null()]).optional().default(''),
    attemptLimit: z.coerce.number().int().min(0).max(50).default(0),
    passingMarks: z.coerce.number().min(0).max(10000).default(0),
    scoringPolicy: z.enum(['no_negative', 'standard', 'custom_ratio']).default('no_negative'),
    customNegativeRatio: z.coerce.number().min(0).max(1).default(0.25),
    partialMarkingEnabled: z.boolean().default(true),
    randomizeQuestions: z.boolean().default(false),
    randomizeOptions: z.boolean().default(true),
    resultVisibility: z
      .enum(['immediate_with_explanations', 'immediate_score_only', 'after_submit', 'after_close', 'hidden'])
      .default('immediate_with_explanations'),
    showExplanations: z.boolean().default(true),
    allowReview: z.boolean().default(true),
    topicsText: z.string().max(500).optional().default(''),
    startsAt: z.string().optional().default(''),
    endsAt: z.string().optional().default(''),
  })
  .superRefine((d, ctx) => {
    if (d.visibility === 'batch_restricted' && (!d.batchIds || d.batchIds.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['batchIds'],
        message: 'Select at least one batch or switch visibility to Branch/Institute-wide.',
      });
    }
    if (d.startsAt && d.endsAt && new Date(d.endsAt) <= new Date(d.startsAt)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endsAt'],
        message: 'End date/time must be after start date/time.',
      });
    }
  });

export const selfPracticeFormSchema = z.object({
  title: z.string().max(200).optional().default(''),
  subjectId: z.string().optional().default(''),
  difficulty: z.enum(['all', 'easy', 'medium', 'hard']).default('all'),
  questionCount: z.coerce.number().int().min(1).max(50).default(5),
  durationMinutes: z.union([z.coerce.number().int().min(1).max(180), z.literal(''), z.null()]).optional().default(''),
});

export function buildQuizDefaults(quiz) {
  if (!quiz) {
    return {
      title: '',
      description: '',
      instructions: '',
      quizType: 'practice',
      subjectId: '',
      visibility: 'batch_restricted',
      batchIds: [],
      durationMinutes: '',
      attemptLimit: 0,
      passingMarks: 0,
      scoringPolicy: 'no_negative',
      customNegativeRatio: 0.25,
      partialMarkingEnabled: true,
      randomizeQuestions: false,
      randomizeOptions: true,
      resultVisibility: 'immediate_with_explanations',
      showExplanations: true,
      allowReview: true,
      topicsText: '',
      startsAt: '',
      endsAt: '',
    };
  }
  return {
    title: quiz.title || '',
    description: quiz.description || '',
    instructions: quiz.instructions || '',
    quizType: quiz.quizType && quiz.quizType !== 'self_practice' ? quiz.quizType : 'practice',
    subjectId: quiz.subjectId ? String(quiz.subjectId) : '',
    visibility: quiz.visibility && quiz.visibility !== 'self_only' ? quiz.visibility : 'batch_restricted',
    batchIds: (quiz.batchIds || []).map(String),
    durationMinutes: quiz.durationMinutes ?? '',
    attemptLimit: quiz.attemptLimit ?? 0,
    passingMarks: quiz.passingMarks ?? 0,
    scoringPolicy: quiz.scoringPolicy || 'no_negative',
    customNegativeRatio: quiz.customNegativeRatio ?? 0.25,
    partialMarkingEnabled: quiz.partialMarkingEnabled !== false,
    randomizeQuestions: Boolean(quiz.randomizeQuestions),
    randomizeOptions: quiz.randomizeOptions !== false,
    resultVisibility: quiz.resultVisibility || 'immediate_with_explanations',
    showExplanations: quiz.showExplanations !== false,
    allowReview: quiz.allowReview !== false,
    topicsText: Array.isArray(quiz.topics) ? quiz.topics.join(', ') : '',
    startsAt: toDateTimeLocal(quiz.startsAt),
    endsAt: toDateTimeLocal(quiz.endsAt),
  };
}

export function buildQuizPayload(form) {
  const topics = [...new Set(String(form.topicsText || '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean))];
  return {
    title: form.title.trim(),
    description: form.description || '',
    instructions: form.instructions || '',
    quizType: form.quizType,
    subjectId: form.subjectId || null,
    visibility: form.visibility,
    batchIds: form.visibility === 'batch_restricted' ? form.batchIds || [] : [],
    durationMinutes: form.durationMinutes ? Number(form.durationMinutes) : null,
    attemptLimit: Number(form.attemptLimit || 0),
    passingMarks: Number(form.passingMarks || 0),
    scoringPolicy: form.scoringPolicy,
    customNegativeRatio: Number(form.customNegativeRatio ?? 0.25),
    partialMarkingEnabled: Boolean(form.partialMarkingEnabled),
    randomizeQuestions: Boolean(form.randomizeQuestions),
    randomizeOptions: Boolean(form.randomizeOptions),
    resultVisibility: form.resultVisibility,
    showExplanations: Boolean(form.showExplanations),
    allowReview: Boolean(form.allowReview),
    topics,
    startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
    endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
  };
}
