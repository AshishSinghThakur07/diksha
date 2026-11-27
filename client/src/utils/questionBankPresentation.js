// client/src/utils/questionBankPresentation.js
// Pure client-side validation schemas (Zod), payload formatters, and presentation metadata for Question Bank (Module 26).

import { z } from 'zod';

export const QUESTION_TYPES = [
  'single_choice',
  'multiple_choice',
  'true_false',
  'fill_blank',
  'short_answer',
  'long_answer',
  'subjective',
];

export const OPTION_BASED_TYPES = new Set(['single_choice', 'multiple_choice', 'true_false']);
export const DIFFICULTY_LEVELS = ['easy', 'medium', 'hard'];
export const QUESTION_STATUSES = ['draft', 'published', 'archived'];

export const QUESTION_TYPE_META = {
  single_choice:   { label: 'Single Choice MCQ', badge: 'info', autoGraded: true },
  multiple_choice: { label: 'Multiple Choice MCQ', badge: 'info', autoGraded: true },
  true_false:      { label: 'True / False', badge: 'success', autoGraded: true },
  fill_blank:      { label: 'Fill in the Blanks', badge: 'warning', autoGraded: true },
  short_answer:    { label: 'Short Answer', badge: 'neutral', autoGraded: false },
  long_answer:     { label: 'Long Answer', badge: 'neutral', autoGraded: false },
  subjective:      { label: 'Subjective / Derivation', badge: 'neutral', autoGraded: false },
};

export const DIFFICULTY_META = {
  easy:   { label: 'Easy', colorClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  medium: { label: 'Medium', colorClass: 'bg-amber-50 text-amber-700 border-amber-200' },
  hard:   { label: 'Hard', colorClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

export const QUESTION_STATUS_META = {
  draft:     { label: 'Draft', badge: 'neutral' },
  published: { label: 'Published', badge: 'success' },
  archived:  { label: 'Archived', badge: 'danger' },
};

export const BANK_VISIBILITY_META = {
  private:    { label: 'Private (Owner Only)', badge: 'neutral' },
  department: { label: 'Department / Branch', badge: 'info' },
  institute:  { label: 'Institute-Wide', badge: 'success' },
};

export const createEmptyOption = (index = 0) => ({
  optionId: `opt_${index + 1}`,
  text: '',
  attachmentFileId: null,
  isCorrect: false,
});

export const createTrueFalseOptions = () => [
  { optionId: 'opt_true', text: 'True', attachmentFileId: null, isCorrect: true },
  { optionId: 'opt_false', text: 'False', attachmentFileId: null, isCorrect: false },
];

export const questionEditorSchema = z
  .object({
    branchId: z.string().optional().default(''),
    academicSessionId: z.string().optional().default(''),
    courseId: z.string().optional().default(''),
    subjectId: z.string().optional().default(''),
    chapterNumber: z.union([z.coerce.number().int().min(1).max(999), z.literal(''), z.null()]).optional().default(''),
    chapterTitle: z.string().max(150, 'Chapter title cannot exceed 150 characters').optional().default(''),
    topic: z.string().max(150, 'Topic cannot exceed 150 characters').optional().default(''),
    learningOutcome: z.string().max(300, 'Learning outcome cannot exceed 300 characters').optional().default(''),
    questionType: z.enum(QUESTION_TYPES),
    questionText: z.string().trim().min(3, 'Question stem must be at least 3 characters').max(10000),
    difficulty: z.enum(DIFFICULTY_LEVELS).default('medium'),
    marks: z.coerce.number().min(0.25, 'Marks must be at least 0.25').max(1000),
    negativeMarks: z.coerce.number().min(0, 'Negative marks cannot be negative').max(1000).default(0),
    partialMarkingAllowed: z.boolean().default(false),
    status: z.enum(['draft', 'published']).default('draft'),
    tagsInput: z.string().max(400).optional().default(''),
    explanation: z.string().max(5000).optional().default(''),
    acceptedAnswersText: z.string().max(3000).optional().default(''),
    caseSensitive: z.boolean().default(false),
    trimWhitespace: z.boolean().default(true),
    blankCount: z.coerce.number().int().min(1).max(20).optional().default(1),
    minWordCount: z.union([z.coerce.number().int().min(0).max(10000), z.literal(''), z.null()]).optional().default(''),
    maxWordCount: z.union([z.coerce.number().int().min(1).max(20000), z.literal(''), z.null()]).optional().default(''),
    sampleAnswer: z.string().max(10000).optional().default(''),
    rubric: z.string().max(5000).optional().default(''),
    shuffleOptionsDefault: z.boolean().default(false),
    questionBankId: z.string().optional().default(''),
    changeNote: z.string().max(300).optional().default(''),
    options: z
      .array(
        z.object({
          optionId: z.string().trim().min(1).max(40),
          text: z.string(),
          attachmentFileId: z.string().nullable().optional().default(null),
          isCorrect: z.boolean().default(false),
        })
      )
      .optional()
      .default([]),
  })
  .superRefine((val, ctx) => {
    if (Number(val.negativeMarks || 0) > Number(val.marks || 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['negativeMarks'],
        message: 'Negative marks cannot exceed positive marks.',
      });
    }
    if (val.minWordCount !== '' && val.maxWordCount !== '' && val.minWordCount !== null && val.maxWordCount !== null) {
      if (Number(val.minWordCount) > Number(val.maxWordCount)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['maxWordCount'],
          message: 'Maximum word count must be >= minimum word count.',
        });
      }
    }

    if (OPTION_BASED_TYPES.has(val.questionType)) {
      const filled = (val.options || []).filter((o) => String(o.text || '').trim().length > 0);
      if (val.questionType === 'true_false' && filled.length !== 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: 'True/False questions require exactly 2 options.',
        });
      } else if (filled.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: 'At least 2 non-empty options are required.',
        });
      }
      const correctCount = filled.filter((o) => o.isCorrect).length;
      if ((val.questionType === 'single_choice' || val.questionType === 'true_false') && correctCount !== 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: 'Select exactly 1 correct option.',
        });
      } else if (val.questionType === 'multiple_choice' && correctCount < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['options'],
          message: 'Select at least 1 correct option.',
        });
      }
    } else if (val.questionType === 'fill_blank') {
      const accepted = parseCommaOrLineList(val.acceptedAnswersText);
      if (accepted.length < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['acceptedAnswersText'],
          message: 'Provide at least 1 accepted answer for fill-in-the-blanks.',
        });
      }
    }
  });

export const questionBankCollectionSchema = z.object({
  name: z.string().trim().min(2, 'Collection name must be at least 2 characters').max(200),
  description: z.string().max(2000).optional().default(''),
  branchId: z.string().optional().default(''),
  academicSessionId: z.string().optional().default(''),
  courseId: z.string().optional().default(''),
  subjectId: z.string().optional().default(''),
  visibility: z.enum(['private', 'department', 'institute']).default('department'),
});

export function parseCommaOrLineList(text = '') {
  return [
    ...new Set(
      String(text || '')
        .split(/[\n,]/)
        .map((x) => x.trim())
        .filter(Boolean)
    ),
  ];
}

export function buildQuestionEditorDefaults(question = null) {
  if (!question) {
    return {
      branchId: '',
      academicSessionId: '',
      courseId: '',
      subjectId: '',
      chapterNumber: '',
      chapterTitle: '',
      topic: '',
      learningOutcome: '',
      questionType: 'single_choice',
      questionText: '',
      difficulty: 'medium',
      marks: 4,
      negativeMarks: 1,
      partialMarkingAllowed: false,
      status: 'draft',
      tagsInput: '',
      explanation: '',
      acceptedAnswersText: '',
      caseSensitive: false,
      trimWhitespace: true,
      blankCount: 1,
      minWordCount: '',
      maxWordCount: '',
      sampleAnswer: '',
      rubric: '',
      shuffleOptionsDefault: false,
      questionBankId: '',
      changeNote: '',
      options: [
        createEmptyOption(0),
        createEmptyOption(1),
        createEmptyOption(2),
        createEmptyOption(3),
      ],
    };
  }

  const correctSet = new Set(question.answerKey?.correctOptionIds || []);
  const mappedOptions = OPTION_BASED_TYPES.has(question.questionType)
    ? (question.options || []).map((opt, idx) => ({
        optionId: opt.optionId || `opt_${idx + 1}`,
        text: opt.text || '',
        attachmentFileId: opt.attachmentFileId ? String(opt.attachmentFileId) : null,
        isCorrect: correctSet.has(opt.optionId),
      }))
    : [];

  return {
    branchId: question.branchId ? String(question.branchId) : '',
    academicSessionId: question.academicSessionId ? String(question.academicSessionId) : '',
    courseId: question.courseId ? String(question.courseId) : '',
    subjectId: question.subjectId ? String(question.subjectId) : '',
    chapterNumber: question.chapterNumber ?? '',
    chapterTitle: question.chapterTitle || '',
    topic: question.topic || '',
    learningOutcome: question.learningOutcome || '',
    questionType: question.questionType || 'single_choice',
    questionText: question.questionText || '',
    difficulty: question.difficulty || 'medium',
    marks: question.marks ?? 1,
    negativeMarks: question.negativeMarks ?? 0,
    partialMarkingAllowed: Boolean(question.partialMarkingAllowed),
    status: question.status === 'published' ? 'published' : 'draft',
    tagsInput: (question.tags || []).join(', '),
    explanation: question.explanation || '',
    acceptedAnswersText: (question.answerKey?.acceptedAnswers || []).join('\n'),
    caseSensitive: Boolean(question.answerKey?.caseSensitive),
    trimWhitespace: question.answerKey?.trimWhitespace !== undefined ? Boolean(question.answerKey.trimWhitespace) : true,
    blankCount: question.typeConfig?.blankCount ?? 1,
    minWordCount: question.typeConfig?.minWordCount ?? '',
    maxWordCount: question.typeConfig?.maxWordCount ?? '',
    sampleAnswer: question.answerKey?.sampleAnswer || '',
    rubric: question.answerKey?.rubric || '',
    shuffleOptionsDefault: Boolean(question.typeConfig?.shuffleOptionsDefault),
    questionBankId: '',
    changeNote: '',
    options: mappedOptions,
  };
}

export function buildQuestionPayload(formValues, { attachmentFileIds = [], isEdit = false, expectedUpdatedAt = null, allowDuplicate = false } = {}) {
  const tags = [...new Set(parseCommaOrLineList(formValues.tagsInput).map((t) => t.toLowerCase()))].slice(0, 15);
  const isOptionType = OPTION_BASED_TYPES.has(formValues.questionType);

  const normalizedOptions = isOptionType
    ? (formValues.options || [])
        .filter((o) => String(o.text || '').trim().length > 0)
        .map((o, idx) => ({
          optionId: String(o.optionId || `opt_${idx + 1}`).trim(),
          text: String(o.text || '').trim(),
          attachmentFileId: o.attachmentFileId || null,
          order: idx + 1,
        }))
    : [];

  const correctOptionIds = isOptionType
    ? (formValues.options || [])
        .filter((o) => String(o.text || '').trim().length > 0 && o.isCorrect)
        .map((o) => String(o.optionId || '').trim())
    : [];

  const acceptedAnswers = parseCommaOrLineList(formValues.acceptedAnswersText);

  const payload = {
    branchId: formValues.branchId || null,
    academicSessionId: formValues.academicSessionId || null,
    courseId: formValues.courseId || null,
    subjectId: formValues.subjectId || null,
    chapterNumber: formValues.chapterNumber === '' || formValues.chapterNumber === null ? null : Number(formValues.chapterNumber),
    chapterTitle: String(formValues.chapterTitle || '').trim(),
    topic: String(formValues.topic || '').trim(),
    learningOutcome: String(formValues.learningOutcome || '').trim(),
    questionType: formValues.questionType,
    questionText: String(formValues.questionText || '').trim(),
    options: normalizedOptions,
    typeConfig: {
      shuffleOptionsDefault: Boolean(formValues.shuffleOptionsDefault),
      blankCount: Number(formValues.blankCount || 1),
      minWordCount: formValues.minWordCount === '' || formValues.minWordCount === null ? null : Number(formValues.minWordCount),
      maxWordCount: formValues.maxWordCount === '' || formValues.maxWordCount === null ? null : Number(formValues.maxWordCount),
    },
    answerKey: isOptionType
      ? {
          correctOptionIds,
          rubric: String(formValues.rubric || '').trim(),
        }
      : {
          acceptedAnswers,
          caseSensitive: Boolean(formValues.caseSensitive),
          trimWhitespace: formValues.trimWhitespace !== false,
          sampleAnswer: String(formValues.sampleAnswer || '').trim(),
          rubric: String(formValues.rubric || '').trim(),
        },
    explanation: String(formValues.explanation || '').trim(),
    difficulty: formValues.difficulty,
    marks: Number(formValues.marks),
    negativeMarks: Number(formValues.negativeMarks || 0),
    partialMarkingAllowed: formValues.questionType === 'multiple_choice' ? Boolean(formValues.partialMarkingAllowed) : false,
    tags,
    attachmentFileIds,
    status: formValues.status || 'draft',
    allowDuplicate: Boolean(allowDuplicate),
  };

  if (formValues.changeNote && String(formValues.changeNote).trim()) {
    payload.changeNote = String(formValues.changeNote).trim();
  }
  if (!isEdit && formValues.questionBankId) {
    payload.questionBankId = formValues.questionBankId;
  }
  if (isEdit && expectedUpdatedAt) {
    payload.expectedUpdatedAt = expectedUpdatedAt;
  }

  return payload;
}

export function getTypeBadgeProps(questionType) {
  return QUESTION_TYPE_META[questionType] || { label: questionType || 'Question', badge: 'neutral', autoGraded: false };
}

export function getDifficultyBadgeProps(difficulty) {
  return DIFFICULTY_META[difficulty] || DIFFICULTY_META.medium;
}

export function getStatusBadgeProps(status) {
  return QUESTION_STATUS_META[status] || { label: status || 'Draft', badge: 'neutral' };
}

export function canShowAcademicFilterSubject(courseId, subjectId, courseSubjects = []) {
  if (!courseId || !courseSubjects.length) return true;
  return courseSubjects.some(
    (cs) => String(cs.courseId) === String(courseId) && String(cs.subjectId) === String(subjectId)
  );
}
