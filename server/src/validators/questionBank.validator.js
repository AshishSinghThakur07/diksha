// server/src/validators/questionBank.validator.js
// Strict Zod schemas & sanitization helpers for DIKSHA Question Bank (Module 26).

const { z } = require('zod');
const { parse, objectIdSchema } = require('./branch.validator');
const {
  QUESTION_TYPES,
  SUB_QUESTION_TYPES,
  IMAGE_INTERACTION_MODES,
  NUMERICAL_COMPARISON_MODES,
  DIFFICULTY_LEVELS,
  QUESTION_STATUSES,
  MAX_OPTIONS,
  MAX_TAGS,
  MAX_ATTACHMENTS,
  MAX_SUB_QUESTIONS,
} = require('../models/Question');
const { QUESTION_BANK_VISIBILITY, QUESTION_BANK_STATUS } = require('../models/QuestionBank');

const DANGEROUS_HTML_PATTERN = /<\s*script\b|<\/\s*script\s*>|javascript\s*:|on(?:error|load|click|mouseover|focus)\s*=/i;

const sanitizePlainText = (value) =>
  [...String(value || '')]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return !(
        (code >= 0x00 && code <= 0x08) ||
        code === 0x0b ||
        code === 0x0c ||
        (code >= 0x0e && code <= 0x1f) ||
        code === 0x7f
      );
    })
    .join('')
    .trim();

const safeText = (min, max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length >= min, `${label} must be at least ${min} character(s).`)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const safeOptionalText = (max, label) =>
  z
    .string()
    .transform(sanitizePlainText)
    .refine((v) => v.length <= max, `${label} cannot exceed ${max} characters.`)
    .refine((v) => !DANGEROUS_HTML_PATTERN.test(v), `${label} contains unsafe script or event-handler markup.`);

const optionalObjectId = z
  .union([objectIdSchema, z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v || null));

const optionalChapterNumber = z
  .union([z.coerce.number().int().min(1).max(999), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const optionalDate = z
  .union([z.coerce.date(), z.null(), z.literal('')])
  .optional()
  .transform((v) => (v === undefined ? undefined : v === '' ? null : v));

const booleanQueryFlag = z
  .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
  .optional()
  .transform((v) => {
    if (v === undefined) return undefined;
    return v === true || v === 'true' || v === '1';
  });

const questionOptionSchema = z.strictObject({
  optionId: safeOptionalText(40, 'Option ID').optional(),
  text: safeText(1, 2000, 'Option text'),
  attachmentFileId: optionalObjectId,
  order: z.coerce.number().int().min(0).max(100).optional(),
});

const blankConfigSchema = z.strictObject({
  blankId: safeText(1, 40, 'Blank ID'),
  label: safeOptionalText(120, 'Blank label').optional().default(''),
  placeholder: safeOptionalText(120, 'Blank placeholder').optional().default(''),
});

const matchingItemSchema = z.strictObject({
  itemId: safeText(1, 40, 'Matching item ID'),
  text: safeText(1, 1000, 'Matching item text'),
  attachmentFileId: optionalObjectId,
});

const orderingItemSchema = z.strictObject({
  itemId: safeText(1, 40, 'Ordering item ID'),
  text: safeText(1, 1000, 'Ordering item text'),
});

const numericalConfigSchema = z.strictObject({
  unit: safeOptionalText(40, 'Numerical unit').optional().default(''),
  decimalPrecision: z.coerce.number().int().min(0).max(6).optional().default(2),
  allowNegative: z.boolean().optional().default(true),
  step: z.union([z.coerce.number().min(0), z.null()]).optional(),
});

const hotspotSchema = z.strictObject({
  hotspotId: safeText(1, 40, 'Hotspot ID'),
  label: safeText(1, 80, 'Hotspot label'),
  xPercent: z.coerce.number().min(0).max(100),
  yPercent: z.coerce.number().min(0).max(100),
});

const subQuestionSchema = z.strictObject({
  subId: safeText(1, 40, 'Sub-question ID'),
  label: safeOptionalText(40, 'Sub-question label').optional().default(''),
  questionType: z.enum(SUB_QUESTION_TYPES),
  questionText: safeText(1, 5000, 'Sub-question text'),
  options: z.array(questionOptionSchema).max(MAX_OPTIONS).optional().default([]),
  blanks: z.array(blankConfigSchema).max(20).optional().default([]),
  numerical: numericalConfigSchema.optional(),
  minWordCount: z.union([z.coerce.number().int().min(0).max(10000), z.null()]).optional(),
  maxWordCount: z.union([z.coerce.number().int().min(1).max(20000), z.null()]).optional(),
  marks: z.coerce.number().min(0.25).max(1000),
  negativeMarks: z.coerce.number().min(0).max(1000).optional().default(0),
  partialMarkingAllowed: z.boolean().optional().default(false),
});

const typeConfigSchema = z
  .strictObject({
    shuffleOptionsDefault: z.boolean().optional(),
    blankCount: z.coerce.number().int().min(1).max(20).optional(),
    minWordCount: z.union([z.coerce.number().int().min(0).max(10000), z.null()]).optional(),
    maxWordCount: z.union([z.coerce.number().int().min(1).max(20000), z.null()]).optional(),
    expectedFormat: safeOptionalText(120, 'Expected format').optional(),
    blanks: z.array(blankConfigSchema).max(20).optional(),
    matching: z
      .strictObject({
        leftItems: z.array(matchingItemSchema).min(2).max(20),
        rightItems: z.array(matchingItemSchema).min(2).max(20),
        shuffleRightDefault: z.boolean().optional().default(true),
      })
      .optional(),
    ordering: z
      .strictObject({
        items: z.array(orderingItemSchema).min(2).max(20),
        shuffleDefault: z.boolean().optional().default(true),
      })
      .optional(),
    numerical: numericalConfigSchema.optional(),
    passage: z
      .strictObject({
        title: safeOptionalText(200, 'Passage title').optional().default(''),
        passageText: safeText(10, 20000, 'Passage text'),
        attachmentFileIds: z.array(objectIdSchema).max(MAX_ATTACHMENTS).optional().default([]),
      })
      .optional(),
    imageQuestion: z
      .strictObject({
        interactionMode: z.enum(IMAGE_INTERACTION_MODES),
        caption: safeOptionalText(300, 'Image caption').optional().default(''),
        altText: safeOptionalText(300, 'Image alt text').optional().default(''),
        hotspots: z.array(hotspotSchema).max(25).optional().default([]),
      })
      .optional(),
    subQuestions: z.array(subQuestionSchema).max(MAX_SUB_QUESTIONS).optional(),
  })
  .optional();

const blankAnswerSchema = z.strictObject({
  blankId: safeText(1, 40, 'Blank ID'),
  acceptedAnswers: z.array(safeText(1, 500, 'Accepted answer')).min(1).max(25),
  caseSensitive: z.boolean().optional().default(false),
  trimWhitespace: z.boolean().optional().default(true),
});

const numericalKeySchema = z.strictObject({
  comparisonMode: z.enum(NUMERICAL_COMPARISON_MODES).optional().default('exact_tolerance'),
  exactValue: z.union([z.coerce.number().finite(), z.null()]).optional(),
  tolerance: z.coerce.number().min(0).max(1e9).optional().default(0),
  minValue: z.union([z.coerce.number().finite(), z.null()]).optional(),
  maxValue: z.union([z.coerce.number().finite(), z.null()]).optional(),
});

const subQuestionKeySchema = z.strictObject({
  subId: safeText(1, 40, 'Sub-question ID'),
  correctOptionIds: z.array(safeText(1, 40, 'Option ID')).max(MAX_OPTIONS).optional(),
  acceptedAnswers: z.array(safeText(1, 1000, 'Accepted answer')).max(25).optional(),
  blankAnswers: z.array(blankAnswerSchema).max(20).optional(),
  caseSensitive: z.boolean().optional(),
  trimWhitespace: z.boolean().optional(),
  numericalKey: numericalKeySchema.optional(),
  sampleAnswer: safeOptionalText(10000, 'Sample answer').optional(),
  rubric: safeOptionalText(5000, 'Rubric').optional(),
});

const answerKeySchema = z
  .strictObject({
    correctOptionIds: z.array(safeText(1, 40, 'Option ID')).max(MAX_OPTIONS).optional(),
    acceptedAnswers: z.array(safeText(1, 1000, 'Accepted answer')).max(25).optional(),
    blankAnswers: z.array(blankAnswerSchema).max(20).optional(),
    matchingPairs: z
      .array(
        z.strictObject({
          leftId: safeText(1, 40, 'Left item ID'),
          rightId: safeText(1, 40, 'Right item ID'),
        })
      )
      .max(20)
      .optional(),
    correctOrderIds: z.array(safeText(1, 40, 'Ordering item ID')).max(20).optional(),
    numericalKey: numericalKeySchema.optional(),
    subQuestionKeys: z.array(subQuestionKeySchema).max(MAX_SUB_QUESTIONS).optional(),
    caseSensitive: z.boolean().optional(),
    trimWhitespace: z.boolean().optional(),
    sampleAnswer: safeOptionalText(10000, 'Sample answer').optional(),
    rubric: safeOptionalText(5000, 'Rubric').optional(),
  })
  .optional();

const tagsArraySchema = z
  .array(safeText(1, 40, 'Tag'))
  .max(MAX_TAGS, `At most ${MAX_TAGS} tags are allowed.`)
  .optional();

const attachmentIdsSchema = z
  .array(objectIdSchema)
  .max(MAX_ATTACHMENTS, `At most ${MAX_ATTACHMENTS} attachments are allowed.`)
  .optional();

const questionIdParamSchema = z.strictObject({ id: objectIdSchema });
const bankIdParamSchema = z.strictObject({ id: objectIdSchema });
const bankQuestionParamSchema = z.strictObject({ id: objectIdSchema, questionId: objectIdSchema });
const versionParamSchema = z.strictObject({
  id: objectIdSchema,
  version: z.coerce.number().int().min(1).max(100000),
});

const createQuestionSchema = z.strictObject({
  branchId: optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId: optionalObjectId,
  subjectId: optionalObjectId,
  chapterNumber: optionalChapterNumber,
  chapterTitle: safeOptionalText(150, 'Chapter title').optional().default(''),
  topic: safeOptionalText(150, 'Topic').optional().default(''),
  learningOutcome: safeOptionalText(300, 'Learning outcome').optional().default(''),
  questionType: z.enum(QUESTION_TYPES),
  questionText: safeText(3, 10000, 'Question text'),
  options: z.array(questionOptionSchema).max(MAX_OPTIONS).optional().default([]),
  typeConfig: typeConfigSchema,
  answerKey: answerKeySchema.default({}),
  explanation: safeOptionalText(5000, 'Explanation').optional().default(''),
  difficulty: z.enum(DIFFICULTY_LEVELS).optional().default('medium'),
  marks: z.coerce.number().min(0.25).max(1000).optional().default(1),
  negativeMarks: z.coerce.number().min(0).max(1000).optional().default(0),
  partialMarkingAllowed: z.boolean().optional().default(false),
  tags: tagsArraySchema.default([]),
  attachmentFileIds: attachmentIdsSchema.default([]),
  status: z.enum([QUESTION_STATUSES.DRAFT, QUESTION_STATUSES.PUBLISHED]).optional().default(QUESTION_STATUSES.DRAFT),
  allowDuplicate: z.boolean().optional().default(false),
  questionBankId: optionalObjectId,
  changeNote: safeOptionalText(300, 'Change note').optional().default('Initial question creation'),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const updateQuestionSchema = z
  .strictObject({
    branchId: optionalObjectId,
    academicSessionId: optionalObjectId,
    courseId: optionalObjectId,
    subjectId: optionalObjectId,
    chapterNumber: optionalChapterNumber,
    chapterTitle: safeOptionalText(150, 'Chapter title').optional(),
    topic: safeOptionalText(150, 'Topic').optional(),
    learningOutcome: safeOptionalText(300, 'Learning outcome').optional(),
    questionType: z.enum(QUESTION_TYPES).optional(),
    questionText: safeText(3, 10000, 'Question text').optional(),
    options: z.array(questionOptionSchema).max(MAX_OPTIONS).optional(),
    typeConfig: typeConfigSchema,
    answerKey: answerKeySchema,
    explanation: safeOptionalText(5000, 'Explanation').optional(),
    difficulty: z.enum(DIFFICULTY_LEVELS).optional(),
    marks: z.coerce.number().min(0.25).max(1000).optional(),
    negativeMarks: z.coerce.number().min(0).max(1000).optional(),
    partialMarkingAllowed: z.boolean().optional(),
    tags: tagsArraySchema,
    attachmentFileIds: attachmentIdsSchema,
    status: z.enum([QUESTION_STATUSES.DRAFT, QUESTION_STATUSES.PUBLISHED]).optional(),
    allowDuplicate: z.boolean().optional().default(true),
    changeNote: safeOptionalText(300, 'Change note').optional().default('Question updated'),
    expectedUpdatedAt: optionalDate,
  })
  .refine(
    (obj) => Object.entries(obj).some(([k, v]) => !['allowDuplicate', 'changeNote', 'expectedUpdatedAt'].includes(k) && v !== undefined),
    'Provide at least one field to update.'
  );

const checkDuplicateSchema = z.strictObject({
  subjectId: optionalObjectId,
  questionType: z.enum(QUESTION_TYPES),
  questionText: safeText(3, 10000, 'Question text'),
  options: z.array(questionOptionSchema).max(MAX_OPTIONS).optional().default([]),
  excludeQuestionId: optionalObjectId,
});

const listQuestionsQuerySchema = z.object({
  search: safeOptionalText(120, 'Search').optional(),
  subjectId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
  chapterNumber: z.coerce.number().int().min(1).max(999).optional(),
  topic: safeOptionalText(150, 'Topic').optional(),
  difficulty: z.enum(DIFFICULTY_LEVELS).optional(),
  questionType: z.enum(QUESTION_TYPES).optional(),
  status: z.enum(Object.values(QUESTION_STATUSES)).optional(),
  createdBy: objectIdSchema.optional(),
  questionBankId: objectIdSchema.optional(),
  excludeBankId: objectIdSchema.optional(),
  tag: safeOptionalText(40, 'Tag').optional(),
  tags: safeOptionalText(200, 'Tags').optional(),
  hasAttachments: booleanQueryFlag,
  includeAnswerKey: booleanQueryFlag,
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  sortBy: z.enum(['createdAt', 'updatedAt', 'difficulty', 'marks', 'usageCount', 'version']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

const previewQuestionQuerySchema = z.object({
  includeAnswerKey: booleanQueryFlag,
});

const summaryQuerySchema = z.object({
  subjectId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
});

const restoreVersionSchema = z.strictObject({
  changeNote: safeOptionalText(300, 'Change note').optional().default('Restored from previous version'),
});

const createQuestionBankSchema = z.strictObject({
  name: safeText(2, 200, 'Question bank name'),
  description: safeOptionalText(2000, 'Description').optional().default(''),
  branchId: optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId: optionalObjectId,
  subjectId: optionalObjectId,
  visibility: z.enum(Object.values(QUESTION_BANK_VISIBILITY)).optional().default(QUESTION_BANK_VISIBILITY.DEPARTMENT),
  clientRequestId: z.string().trim().min(1).max(120).optional(),
});

const updateQuestionBankSchema = z
  .strictObject({
    name: safeText(2, 200, 'Question bank name').optional(),
    description: safeOptionalText(2000, 'Description').optional(),
    branchId: optionalObjectId,
    academicSessionId: optionalObjectId,
    courseId: optionalObjectId,
    subjectId: optionalObjectId,
    visibility: z.enum(Object.values(QUESTION_BANK_VISIBILITY)).optional(),
    expectedUpdatedAt: optionalDate,
  })
  .refine(
    (obj) => Object.entries(obj).some(([k, v]) => k !== 'expectedUpdatedAt' && v !== undefined),
    'Provide at least one field to update.'
  );

const listQuestionBanksQuerySchema = z.object({
  search: safeOptionalText(120, 'Search').optional(),
  subjectId: objectIdSchema.optional(),
  courseId: objectIdSchema.optional(),
  academicSessionId: objectIdSchema.optional(),
  branchId: objectIdSchema.optional(),
  visibility: z.enum(Object.values(QUESTION_BANK_VISIBILITY)).optional(),
  status: z.enum(Object.values(QUESTION_BANK_STATUS)).optional(),
  ownerId: objectIdSchema.optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  sortBy: z.enum(['createdAt', 'updatedAt', 'name', 'questionCount']).optional().default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
});

const bankQuestionsAddSchema = z.strictObject({
  questionIds: z.array(objectIdSchema).min(1, 'Select at least one question.').max(100),
});

const bankQuestionsReorderSchema = z.strictObject({
  orderedQuestionIds: z.array(objectIdSchema).min(1).max(500),
});

const bulkImportItemSchema = z.strictObject({
  branchId: optionalObjectId,
  academicSessionId: optionalObjectId,
  courseId: optionalObjectId,
  subjectId: optionalObjectId,
  subjectCode: z.string().trim().max(30).optional(),
  courseCode: z.string().trim().max(30).optional(),
  chapterNumber: optionalChapterNumber,
  chapterTitle: safeOptionalText(150, 'Chapter title').optional().default(''),
  topic: safeOptionalText(150, 'Topic').optional().default(''),
  learningOutcome: safeOptionalText(300, 'Learning outcome').optional().default(''),
  questionType: z.enum(QUESTION_TYPES),
  questionText: safeText(3, 10000, 'Question text'),
  options: z.array(questionOptionSchema).max(MAX_OPTIONS).optional().default([]),
  typeConfig: typeConfigSchema,
  answerKey: answerKeySchema.default({}),
  explanation: safeOptionalText(5000, 'Explanation').optional().default(''),
  difficulty: z.enum(DIFFICULTY_LEVELS).optional().default('medium'),
  marks: z.coerce.number().min(0.25).max(1000).optional().default(1),
  negativeMarks: z.coerce.number().min(0).max(1000).optional().default(0),
  partialMarkingAllowed: z.boolean().optional().default(false),
  tags: tagsArraySchema.default([]),
  status: z.enum([QUESTION_STATUSES.DRAFT, QUESTION_STATUSES.PUBLISHED]).optional(),
});

const bulkImportSchema = z.strictObject({
  questions: z.array(bulkImportItemSchema).min(1, 'Provide at least 1 question to import.').max(200, 'Cannot import more than 200 questions at once.'),
  duplicateMode: z.enum(['skip', 'fail', 'allow']).optional().default('skip'),
  questionBankId: optionalObjectId,
  defaultStatus: z.enum([QUESTION_STATUSES.DRAFT, QUESTION_STATUSES.PUBLISHED]).optional().default(QUESTION_STATUSES.DRAFT),
  dryRun: z.boolean().optional().default(false),
});

const exportQuestionsQuerySchema = listQuestionsQuerySchema.extend({
  format: z.enum(['json', 'csv']).optional().default('json'),
  limit: z.coerce.number().int().min(1).max(500).optional().default(200),
});

module.exports = {
  parse,
  objectIdSchema,
  sanitizePlainText,
  DANGEROUS_HTML_PATTERN,
  questionIdParamSchema,
  bankIdParamSchema,
  bankQuestionParamSchema,
  versionParamSchema,
  createQuestionSchema,
  updateQuestionSchema,
  checkDuplicateSchema,
  listQuestionsQuerySchema,
  previewQuestionQuerySchema,
  summaryQuerySchema,
  restoreVersionSchema,
  createQuestionBankSchema,
  updateQuestionBankSchema,
  listQuestionBanksQuerySchema,
  bankQuestionsAddSchema,
  bankQuestionsReorderSchema,
  bulkImportItemSchema,
  bulkImportSchema,
  exportQuestionsQuerySchema,
};
