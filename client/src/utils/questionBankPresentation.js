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
  'descriptive',
  'matching',
  'ordering',
  'numerical',
  'passage',
  'image_based',
  'multi_part',
];

export const OPTION_BASED_TYPES = new Set(['single_choice', 'multiple_choice', 'true_false']);
export const ADVANCED_STRUCTURED_TYPES = new Set([
  'matching',
  'ordering',
  'numerical',
  'passage',
  'image_based',
  'multi_part',
]);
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
  descriptive:     { label: 'Descriptive / Essay', badge: 'neutral', autoGraded: false },
  matching:        { label: 'Match the Following', badge: 'info', autoGraded: true },
  ordering:        { label: 'Sequence Ordering', badge: 'info', autoGraded: true },
  numerical:       { label: 'Numerical Value / Range', badge: 'warning', autoGraded: true },
  passage:         { label: 'Reading Passage', badge: 'success', autoGraded: false },
  image_based:     { label: 'Image / Diagram Based', badge: 'info', autoGraded: false },
  multi_part:      { label: 'Multi-Part Composite', badge: 'success', autoGraded: false },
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
  const isImageChoice =
    question.questionType === 'image_based' &&
    ['single_choice', 'multiple_choice'].includes(question.typeConfig?.imageQuestion?.interactionMode);
  const mappedOptions =
    OPTION_BASED_TYPES.has(question.questionType) || isImageChoice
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

export function createDefaultAdvancedEditorConfig(questionType = 'matching') {
  return {
    matchingPairs: [
      { leftId: 'L1', leftText: '', rightId: 'R1', rightText: '' },
      { leftId: 'L2', leftText: '', rightId: 'R2', rightText: '' },
    ],
    orderingItems: [
      { itemId: 'I1', text: '' },
      { itemId: 'I2', text: '' },
      { itemId: 'I3', text: '' },
    ],
    numericalComparisonMode: 'exact_tolerance',
    numericalUnit: '',
    numericalPrecision: 2,
    numericalExactValue: '',
    numericalTolerance: 0,
    numericalMinValue: '',
    numericalMaxValue: '',
    numericalAllowNegative: true,
    passageTitle: '',
    passageText: '',
    subQuestions:
      questionType === 'multi_part'
        ? [
            { subId: 'S1', questionType: 'single_choice', questionText: '', marks: 2, optionAText: '', optionBText: '', correctIdx: 0, acceptedAnswer: '', numericalExact: '' },
            { subId: 'S2', questionType: 'descriptive', questionText: '', marks: 4, optionAText: '', optionBText: '', correctIdx: 0, acceptedAnswer: '', numericalExact: '' },
          ]
        : [
            { subId: 'S1', questionType: 'single_choice', questionText: '', marks: 2, optionAText: '', optionBText: '', correctIdx: 0, acceptedAnswer: '', numericalExact: '' },
          ],
    imageInteractionMode: 'single_choice',
    imageCaption: '',
    imageAltText: '',
    blanks: [],
    blankAnswers: [],
  };
}

export function buildAdvancedEditorDefaults(question = null) {
  const base = createDefaultAdvancedEditorConfig(question?.questionType || 'matching');
  if (!question) return base;

  const tc = question.typeConfig || {};
  const ak = question.answerKey || {};

  if (tc.matching?.leftItems?.length) {
    const rightById = new Map((tc.matching.rightItems || []).map((r) => [String(r.itemId), r]));
    const pairByLeft = new Map((ak.matchingPairs || []).map((p) => [String(p.leftId), String(p.rightId)]));
    base.matchingPairs = tc.matching.leftItems.map((left, idx) => {
      const pairedRightId = pairByLeft.get(String(left.itemId)) || tc.matching.rightItems?.[idx]?.itemId || `R${idx + 1}`;
      const right = rightById.get(pairedRightId);
      return {
        leftId: left.itemId || `L${idx + 1}`,
        leftText: left.text || '',
        rightId: pairedRightId,
        rightText: right?.text || '',
      };
    });
  }

  if (tc.ordering?.items?.length) {
    const byId = new Map(tc.ordering.items.map((item) => [String(item.itemId), item]));
    const orderedIds = Array.isArray(ak.correctOrderIds) && ak.correctOrderIds.length
      ? ak.correctOrderIds
      : tc.ordering.items.map((item) => item.itemId);
    base.orderingItems = orderedIds
      .map((id, idx) => byId.get(String(id)) || tc.ordering.items[idx])
      .filter(Boolean)
      .map((item, idx) => ({ itemId: item.itemId || `I${idx + 1}`, text: item.text || '' }));
  }

  if (tc.numerical || ak.numericalKey) {
    base.numericalComparisonMode = ak.numericalKey?.comparisonMode || 'exact_tolerance';
    base.numericalUnit = tc.numerical?.unit || '';
    base.numericalPrecision = tc.numerical?.decimalPrecision ?? 2;
    base.numericalExactValue = ak.numericalKey?.exactValue ?? '';
    base.numericalTolerance = ak.numericalKey?.tolerance ?? 0;
    base.numericalMinValue = ak.numericalKey?.minValue ?? '';
    base.numericalMaxValue = ak.numericalKey?.maxValue ?? '';
    base.numericalAllowNegative = tc.numerical?.allowNegative !== false;
  }

  if (tc.passage) {
    base.passageTitle = tc.passage.title || '';
    base.passageText = tc.passage.passageText || '';
  }

  if (Array.isArray(tc.subQuestions) && tc.subQuestions.length > 0) {
    const keyMap = new Map((ak.subQuestionKeys || []).map((k) => [String(k.subId), k]));
    base.subQuestions = tc.subQuestions.map((sq, idx) => {
      const sk = keyMap.get(String(sq.subId)) || {};
      const opts = sq.options || [];
      const corr0 = sk.correctOptionIds?.[0];
      const correctIdx = corr0 && opts[1]?.optionId === corr0 ? 1 : 0;
      return {
        subId: sq.subId || `S${idx + 1}`,
        questionType: sq.questionType || 'single_choice',
        questionText: sq.questionText || '',
        marks: sq.marks ?? 2,
        optionAText: opts[0]?.text || '',
        optionBText: opts[1]?.text || '',
        correctIdx,
        acceptedAnswer: (sk.acceptedAnswers || [])[0] || sk.sampleAnswer || '',
        numericalExact: sk.numericalKey?.exactValue ?? '',
        extraOptions: opts.length > 2 ? opts.slice(2) : null,
        blanks: sq.blanks || null,
        blankAnswers: sk.blankAnswers || null,
      };
    });
  }

  if (tc.imageQuestion) {
    base.imageInteractionMode = tc.imageQuestion.interactionMode || 'single_choice';
    base.imageCaption = tc.imageQuestion.caption || '';
    base.imageAltText = tc.imageQuestion.altText || '';
  }

  if (Array.isArray(tc.blanks) && tc.blanks.length > 0) {
    base.blanks = tc.blanks;
    base.blankAnswers = ak.blankAnswers || [];
  }

  return base;
}

const isFiniteNum = (v) => v !== '' && v !== null && v !== undefined && Number.isFinite(Number(v));

function validateNumericalCfg(cfg, label = 'Numerical question') {
  const mode = cfg.numericalComparisonMode || 'exact_tolerance';
  if (mode === 'range') {
    if (!isFiniteNum(cfg.numericalMinValue) || !isFiniteNum(cfg.numericalMaxValue)) {
      return { valid: false, message: `${label} requires both minimum and maximum finite bounds.` };
    }
    if (Number(cfg.numericalMinValue) > Number(cfg.numericalMaxValue)) {
      return { valid: false, message: `${label} minimum bound cannot exceed maximum bound.` };
    }
    return { valid: true };
  }
  if (!isFiniteNum(cfg.numericalExactValue)) {
    return { valid: false, message: `${label} requires a valid numeric expected answer.` };
  }
  if (Number(cfg.numericalTolerance || 0) < 0) {
    return { valid: false, message: `${label} tolerance cannot be negative.` };
  }
  return { valid: true };
}

export function validateAdvancedEditorConfig(
  questionType,
  advancedConfig = {},
  { attachmentCount = 0, options = [], acceptedAnswersText = '' } = {}
) {
  const cfg = advancedConfig || {};

  if (questionType === 'matching') {
    const validPairs = (cfg.matchingPairs || []).filter((p) => String(p.leftText || '').trim() && String(p.rightText || '').trim());
    if (validPairs.length < 2) {
      return { valid: false, message: 'Matching questions require at least 2 complete left-right pairs.' };
    }
    return { valid: true };
  }

  if (questionType === 'ordering') {
    const validItems = (cfg.orderingItems || []).filter((it) => String(it.text || '').trim());
    if (validItems.length < 2) {
      return { valid: false, message: 'Ordering questions require at least 2 non-empty sequence items.' };
    }
    return { valid: true };
  }

  if (questionType === 'numerical') {
    return validateNumericalCfg(cfg);
  }

  if (questionType === 'passage' || questionType === 'multi_part') {
    if (questionType === 'passage' && String(cfg.passageText || '').trim().length < 10) {
      return { valid: false, message: 'Reading passage body must be at least 10 characters.' };
    }
    const subs = Array.isArray(cfg.subQuestions) ? cfg.subQuestions : [];
    const minSubs = questionType === 'multi_part' ? 2 : 1;
    if (subs.length < minSubs) {
      return { valid: false, message: `${questionType === 'multi_part' ? 'Multi-part' : 'Passage'} questions require at least ${minSubs} sub-question(s).` };
    }
    for (let i = 0; i < subs.length; i += 1) {
      const sp = subs[i];
      if (!String(sp.questionText || '').trim()) {
        return { valid: false, message: `Sub-question ${i + 1} requires prompt text.` };
      }
      if (sp.questionType === 'single_choice' && (!String(sp.optionAText || '').trim() || !String(sp.optionBText || '').trim())) {
        return { valid: false, message: `Sub-question ${i + 1} (Single Choice) requires both Option A and Option B.` };
      }
      if (sp.questionType === 'fill_blank' && !String(sp.acceptedAnswer || '').trim()) {
        return { valid: false, message: `Sub-question ${i + 1} (Fill Blank) requires an accepted answer.` };
      }
      if (sp.questionType === 'numerical' && !isFiniteNum(sp.numericalExact)) {
        return { valid: false, message: `Sub-question ${i + 1} (Numerical) requires an expected numeric value.` };
      }
    }
    return { valid: true };
  }

  if (questionType === 'image_based') {
    if (attachmentCount < 1) {
      return { valid: false, message: 'Image-based questions require at least 1 attached diagram or image file.' };
    }
    const mode = cfg.imageInteractionMode || 'single_choice';
    if (mode === 'single_choice' || mode === 'multiple_choice') {
      const filled = (options || []).filter((o) => String(o.text || '').trim());
      if (filled.length < 2) {
        return { valid: false, message: 'Image choice mode requires at least 2 non-empty options.' };
      }
      const correctCount = filled.filter((o) => o.isCorrect).length;
      if (mode === 'single_choice' && correctCount !== 1) {
        return { valid: false, message: 'Image single-choice mode requires exactly 1 correct option.' };
      }
      if (mode === 'multiple_choice' && correctCount < 1) {
        return { valid: false, message: 'Image multiple-choice mode requires at least 1 correct option.' };
      }
    } else if (mode === 'fill_blank' && parseCommaOrLineList(acceptedAnswersText).length < 1) {
      return { valid: false, message: 'Image fill-blank mode requires at least 1 accepted answer.' };
    } else if (mode === 'numerical') {
      return validateNumericalCfg(cfg, 'Image numerical mode');
    }
    return { valid: true };
  }

  return { valid: true };
}

export function buildQuestionPayload(
  formValues,
  { attachmentFileIds = [], isEdit = false, expectedUpdatedAt = null, allowDuplicate = false, advancedConfig = null } = {}
) {
  const tags = [...new Set(parseCommaOrLineList(formValues.tagsInput).map((t) => t.toLowerCase()))].slice(0, 15);
  const cfg = advancedConfig || {};
  const imageMode = cfg.imageInteractionMode || 'single_choice';
  const isImageChoice =
    formValues.questionType === 'image_based' && ['single_choice', 'multiple_choice'].includes(imageMode);
  const isOptionType = OPTION_BASED_TYPES.has(formValues.questionType) || isImageChoice;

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

  const typeConfig = {
    shuffleOptionsDefault: Boolean(formValues.shuffleOptionsDefault),
    blankCount: Number(formValues.blankCount || 1),
    minWordCount: formValues.minWordCount === '' || formValues.minWordCount === null ? null : Number(formValues.minWordCount),
    maxWordCount: formValues.maxWordCount === '' || formValues.maxWordCount === null ? null : Number(formValues.maxWordCount),
  };

  let answerKey = isOptionType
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
      };

  const buildNumericalBlock = () => {
    const nCfg = {
      unit: String(cfg.numericalUnit || '').trim(),
      decimalPrecision: Number(cfg.numericalPrecision ?? 2),
      allowNegative: cfg.numericalAllowNegative !== false,
    };
    const mode = cfg.numericalComparisonMode || 'exact_tolerance';
    const nKey =
      mode === 'range'
        ? {
            comparisonMode: 'range',
            minValue: Number(cfg.numericalMinValue),
            maxValue: Number(cfg.numericalMaxValue),
          }
        : {
            comparisonMode: 'exact_tolerance',
            exactValue: Number(cfg.numericalExactValue),
            tolerance: Number(cfg.numericalTolerance || 0),
          };
    return { nCfg, nKey };
  };

  if (formValues.questionType === 'fill_blank' && Array.isArray(cfg.blanks) && cfg.blanks.length > 0) {
    typeConfig.blanks = cfg.blanks;
    typeConfig.blankCount = cfg.blanks.length;
    if (Array.isArray(cfg.blankAnswers) && cfg.blankAnswers.length > 0) {
      answerKey.blankAnswers = cfg.blankAnswers;
    }
  } else if (formValues.questionType === 'matching') {
    const validPairs = (cfg.matchingPairs || []).filter((p) => String(p.leftText || '').trim() && String(p.rightText || '').trim());
    typeConfig.matching = {
      leftItems: validPairs.map((p, idx) => ({ itemId: p.leftId || `L${idx + 1}`, text: String(p.leftText).trim() })),
      rightItems: validPairs.map((p, idx) => ({ itemId: p.rightId || `R${idx + 1}`, text: String(p.rightText).trim() })),
      shuffleRightDefault: true,
    };
    answerKey = {
      matchingPairs: validPairs.map((p, idx) => ({ leftId: p.leftId || `L${idx + 1}`, rightId: p.rightId || `R${idx + 1}` })),
      rubric: String(formValues.rubric || '').trim(),
    };
  } else if (formValues.questionType === 'ordering') {
    const validItems = (cfg.orderingItems || [])
      .filter((it) => String(it.text || '').trim())
      .map((it, idx) => ({ itemId: it.itemId || `I${idx + 1}`, text: String(it.text).trim() }));
    typeConfig.ordering = { items: validItems, shuffleDefault: true };
    answerKey = {
      correctOrderIds: validItems.map((it) => it.itemId),
      rubric: String(formValues.rubric || '').trim(),
    };
  } else if (formValues.questionType === 'numerical') {
    const { nCfg, nKey } = buildNumericalBlock();
    typeConfig.numerical = nCfg;
    answerKey = {
      numericalKey: nKey,
      sampleAnswer: String(formValues.sampleAnswer || '').trim(),
      rubric: String(formValues.rubric || '').trim(),
    };
  } else if (formValues.questionType === 'passage' || formValues.questionType === 'multi_part') {
    if (formValues.questionType === 'passage') {
      typeConfig.passage = {
        title: String(cfg.passageTitle || '').trim(),
        passageText: String(cfg.passageText || '').trim(),
      };
    }
    const rawSubs = Array.isArray(cfg.subQuestions) ? cfg.subQuestions : [];
    typeConfig.subQuestions = rawSubs.map((sp, idx) => {
      const subId = sp.subId || `S${idx + 1}`;
      const baseSub = {
        subId,
        questionType: sp.questionType || 'single_choice',
        questionText: String(sp.questionText || '').trim(),
        marks: Number(sp.marks || 1),
        negativeMarks: 0,
        partialMarkingAllowed: false,
      };
      if (baseSub.questionType === 'single_choice') {
        baseSub.options = [
          { optionId: 'opt_1', text: String(sp.optionAText || '').trim(), order: 1 },
          { optionId: 'opt_2', text: String(sp.optionBText || '').trim(), order: 2 },
          ...(Array.isArray(sp.extraOptions) ? sp.extraOptions : []),
        ];
      } else if (Array.isArray(sp.blanks) && sp.blanks.length > 0) {
        baseSub.blanks = sp.blanks;
      }
      return baseSub;
    });
    answerKey = {
      subQuestionKeys: rawSubs.map((sp, idx) => {
        const subId = sp.subId || `S${idx + 1}`;
        const qType = sp.questionType || 'single_choice';
        if (qType === 'single_choice') {
          return { subId, correctOptionIds: [Number(sp.correctIdx) === 1 ? 'opt_2' : 'opt_1'] };
        }
        if (qType === 'fill_blank') {
          return sp.blankAnswers?.length
            ? { subId, blankAnswers: sp.blankAnswers }
            : { subId, acceptedAnswers: parseCommaOrLineList(sp.acceptedAnswer || '') };
        }
        if (qType === 'numerical') {
          return {
            subId,
            numericalKey: {
              comparisonMode: 'exact_tolerance',
              exactValue: Number(sp.numericalExact),
              tolerance: 0,
            },
          };
        }
        return { subId, sampleAnswer: String(sp.acceptedAnswer || '').trim() };
      }),
      rubric: String(formValues.rubric || '').trim(),
    };
  } else if (formValues.questionType === 'image_based') {
    typeConfig.imageQuestion = {
      interactionMode: imageMode,
      caption: String(cfg.imageCaption || '').trim(),
      altText: String(cfg.imageAltText || '').trim(),
      hotspots: [],
    };
    if (imageMode === 'numerical') {
      const { nCfg, nKey } = buildNumericalBlock();
      typeConfig.numerical = nCfg;
      answerKey = {
        numericalKey: nKey,
        sampleAnswer: String(formValues.sampleAnswer || '').trim(),
        rubric: String(formValues.rubric || '').trim(),
      };
    }
  }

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
    typeConfig,
    answerKey,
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
