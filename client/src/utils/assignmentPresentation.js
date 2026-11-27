// client/src/utils/assignmentPresentation.js
// Pure presentation metadata, formatting helpers, and shared Zod schemas for Module 24.

import { z } from 'zod';

export const ASSIGNMENT_STATUS_META = Object.freeze({
  draft:     { label: 'Draft',     tone: 'bg-slate-100 text-slate-700 border-slate-200' },
  scheduled: { label: 'Scheduled', tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  published: { label: 'Published', tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  closed:    { label: 'Closed',    tone: 'bg-amber-100 text-amber-800 border-amber-200' },
  archived:  { label: 'Archived',  tone: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
  deleted:   { label: 'Deleted',   tone: 'bg-rose-100 text-rose-700 border-rose-200' },
});

export const STUDENT_STATUS_META = Object.freeze({
  pending:                { label: 'Pending',                tone: 'bg-sky-100 text-sky-800 border-sky-200' },
  overdue:                { label: 'Overdue',                tone: 'bg-rose-100 text-rose-800 border-rose-200' },
  submitted:              { label: 'Submitted',              tone: 'bg-indigo-100 text-indigo-800 border-indigo-200' },
  under_review:           { label: 'Under Review',           tone: 'bg-violet-100 text-violet-800 border-violet-200' },
  evaluated:              { label: 'Evaluated',              tone: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  resubmission_requested: { label: 'Revision Requested',     tone: 'bg-amber-100 text-amber-800 border-amber-200' },
});

export const ASSIGNMENT_TYPE_LABELS = Object.freeze({
  homework:           'Homework',
  classwork:          'Classwork',
  project:            'Project',
  worksheet:          'Worksheet',
  practical:          'Practical',
  research:           'Research',
  reading_task:       'Reading Task',
  written_assignment: 'Written Assignment',
  other:              'Other',
});

export const SUBMISSION_TYPE_LABELS = Object.freeze({
  file:          'File Upload Only',
  text:          'Written Response Only',
  file_and_text: 'File Upload + Written Notes',
});

export const DIFFICULTY_LABELS = Object.freeze({
  all:          'All Levels',
  beginner:     'Beginner',
  intermediate: 'Intermediate',
  advanced:     'Advanced',
});

export const assignmentStatusMeta = (status) =>
  ASSIGNMENT_STATUS_META[status] || { label: status || 'Unknown', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const studentStatusMeta = (status) =>
  STUDENT_STATUS_META[status] || { label: status || 'Pending', tone: 'bg-slate-100 text-slate-700 border-slate-200' };

export const assignmentTypeLabel = (type) => ASSIGNMENT_TYPE_LABELS[type] || 'Homework';

export const submissionTypeLabel = (type) => SUBMISSION_TYPE_LABELS[type] || type;

export const isPastDue = (dueAt, nowMs = Date.now()) => {
  if (!dueAt) return false;
  const ts = new Date(dueAt).getTime();
  return Number.isFinite(ts) && ts < nowMs;
};

export const formatDueDateLabel = (dueAt) => {
  if (!dueAt) return 'No due date';
  const d = new Date(dueAt);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatMarksDisplay = (submission, maximumMarks) => {
  if (!submission || submission.marksAwarded === null || submission.marksAwarded === undefined) {
    return `— / ${maximumMarks ?? 0}`;
  }
  return `${submission.marksAwarded} / ${maximumMarks ?? 0}`;
};

export const assignmentFormSchema = z
  .object({
    title:                  z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
    description:            z.string().trim().max(3000).optional().default(''),
    instructions:           z.string().trim().max(8000).optional().default(''),
    branchId:               z.string().optional().default(''),
    academicSessionId:      z.string().optional().default(''),
    courseId:               z.string().optional().default(''),
    subjectId:              z.string().optional().default(''),
    chapterNumber:          z.union([z.coerce.number().int().min(1).max(999), z.literal('')]).optional().default(''),
    chapterTitle:           z.string().trim().max(150).optional().default(''),
    topic:                  z.string().trim().max(150).optional().default(''),
    assignmentType:         z.enum(Object.keys(ASSIGNMENT_TYPE_LABELS)).default('homework'),
    difficultyLevel:        z.enum(Object.keys(DIFFICULTY_LABELS)).default('all'),
    batchIds:               z.array(z.string()).default([]),
    referenceFileIds:       z.array(z.string()).default([]),
    maximumMarks:           z.coerce.number().min(1, 'Maximum marks must be at least 1.').max(10000),
    passingMarks:           z.union([z.coerce.number().min(0).max(10000), z.literal('')]).optional().default(''),
    availableFrom:          z.string().optional().default(''),
    dueAt:                  z.string().min(1, 'Due date and time is required.'),
    allowLateSubmission:    z.boolean().default(false),
    allowResubmission:      z.boolean().default(false),
    maximumAttempts:        z.coerce.number().int().min(1).max(20).default(1),
    allowedSubmissionTypes: z.array(z.enum(['file', 'text', 'file_and_text'])).min(1, 'Select at least one submission format.'),
    maximumFileCount:       z.coerce.number().int().min(1).max(10).default(5),
    maximumTextLength:      z.coerce.number().int().min(100).max(50000).default(10000),
    status:                 z.enum(['draft', 'scheduled', 'published']).default('published'),
    scheduledAt:            z.string().optional().default(''),
  })
  .superRefine((val, ctx) => {
    if (!val.batchIds || val.batchIds.length === 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['batchIds'], message: 'Select at least one target batch.' });
    }
    if (val.passingMarks !== '' && Number(val.passingMarks) > Number(val.maximumMarks)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['passingMarks'],
        message: 'Passing marks cannot exceed maximum marks.',
      });
    }
    if (val.dueAt && Number.isNaN(new Date(val.dueAt).getTime())) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['dueAt'], message: 'Enter a valid due date.' });
    }
    if (val.availableFrom && val.dueAt && new Date(val.availableFrom).getTime() > new Date(val.dueAt).getTime()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['availableFrom'],
        message: 'Available-from time must be before due date.',
      });
    }
    if (val.status === 'scheduled') {
      if (!val.scheduledAt || Number.isNaN(new Date(val.scheduledAt).getTime()) || new Date(val.scheduledAt).getTime() <= Date.now()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['scheduledAt'],
          message: 'Scheduled publication time must be in the future.',
        });
      }
    }
  });

export const createSubmissionFormSchema = (assignment) => {
  const maxText = assignment?.maximumTextLength || 10000;
  const maxFiles = assignment?.maximumFileCount || 5;
  const allowedTypes = assignment?.allowedSubmissionTypes?.length
    ? assignment.allowedSubmissionTypes
    : ['file', 'text', 'file_and_text'];

  return z
    .object({
      submissionType: z.enum(['file', 'text', 'file_and_text']),
      textResponse:   z.string().trim().max(maxText, `Text response cannot exceed ${maxText} characters.`).default(''),
      fileIds:        z.array(z.string()).max(maxFiles, `At most ${maxFiles} file(s) may be attached.`).default([]),
    })
    .superRefine((val, ctx) => {
      if (!allowedTypes.includes(val.submissionType)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['submissionType'],
          message: 'Selected submission format is not allowed for this assignment.',
        });
      }
      if ((val.submissionType === 'text' || val.submissionType === 'file_and_text') && !val.textResponse.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['textResponse'],
          message: 'Please write your answer before submitting.',
        });
      }
      if ((val.submissionType === 'file' || val.submissionType === 'file_and_text') && val.fileIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['fileIds'],
          message: 'Upload at least one assignment file.',
        });
      }
    });
};

export const createEvaluationFormSchema = (maximumMarks = 100) =>
  z.object({
    marksAwarded: z.coerce
      .number({ invalid_type_error: 'Enter numeric marks.' })
      .min(0, 'Marks cannot be negative.')
      .max(maximumMarks, `Marks cannot exceed ${maximumMarks}.`),
    teacherFeedback: z.string().trim().max(4000, 'Feedback cannot exceed 4000 characters.').optional().default(''),
  });

export const requestResubmissionFormSchema = z.object({
  reason: z.string().trim().min(3, 'Provide clear revision instructions (at least 3 characters).').max(2000),
  teacherFeedback: z.string().trim().max(4000).optional().default(''),
});
