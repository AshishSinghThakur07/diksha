// server/src/models/Question.js
// Centralized tenant-scoped Question model for DIKSHA Question Bank (Module 26 + Module 27 + Module 28).
// Uses strongly typed Mongoose subdocuments per question category (avoiding unrestricted generic JSON blobs).

const crypto = require('crypto');
const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const QUESTION_TYPES = Object.freeze([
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
]);

const SUB_QUESTION_TYPES = Object.freeze([
  'single_choice',
  'multiple_choice',
  'true_false',
  'fill_blank',
  'numerical',
  'short_answer',
  'descriptive',
]);

const IMAGE_INTERACTION_MODES = Object.freeze([
  'single_choice',
  'multiple_choice',
  'fill_blank',
  'numerical',
  'short_answer',
  'descriptive',
]);

const NUMERICAL_COMPARISON_MODES = Object.freeze(['exact_tolerance', 'range']);

const OPTION_BASED_TYPES = new Set(['single_choice', 'multiple_choice', 'true_false']);
const OBJECTIVE_TEXT_TYPES = new Set(['fill_blank']);
const MANUAL_EVALUATION_TYPES = new Set(['long_answer', 'subjective', 'descriptive']);
const AUTO_ADVANCED_TYPES = new Set(['matching', 'ordering', 'numerical']);
const COMPOSITE_TYPES = new Set(['passage', 'multi_part']);

const DIFFICULTY_LEVELS = Object.freeze(['easy', 'medium', 'hard']);

const QUESTION_STATUSES = Object.freeze({
  DRAFT:     'draft',
  PUBLISHED: 'published',
  ARCHIVED:  'archived',
});

const EVALUATION_METHODS = Object.freeze({
  AUTO:   'auto',
  MANUAL: 'manual',
  HYBRID: 'hybrid',
});

const MAX_OPTIONS = 10;
const MAX_TAGS = 15;
const MAX_ATTACHMENTS = 10;
const MAX_SUB_QUESTIONS = 25;

const normalizeTextForSignature = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const computeDuplicateSignature = ({ subjectId, questionType, questionText, options = [], typeConfig = {} }) => {
  const canonicalOptions = Array.isArray(options)
    ? options
        .map((o) => normalizeTextForSignature(o?.text || ''))
        .filter(Boolean)
        .sort()
    : [];

  const structuredExtra = {};
  if (questionType === 'matching' && typeConfig?.matching) {
    structuredExtra.left = (typeConfig.matching.leftItems || []).map((x) => normalizeTextForSignature(x?.text));
    structuredExtra.right = (typeConfig.matching.rightItems || []).map((x) => normalizeTextForSignature(x?.text));
  } else if (questionType === 'ordering' && typeConfig?.ordering) {
    structuredExtra.items = (typeConfig.ordering.items || []).map((x) => normalizeTextForSignature(x?.text));
  } else if (questionType === 'passage' && typeConfig?.passage) {
    structuredExtra.passage = normalizeTextForSignature(typeConfig.passage.passageText);
    structuredExtra.subCount = Array.isArray(typeConfig.subQuestions) ? typeConfig.subQuestions.length : 0;
  } else if (questionType === 'multi_part' && Array.isArray(typeConfig?.subQuestions)) {
    structuredExtra.subStems = typeConfig.subQuestions.map((sq) => normalizeTextForSignature(sq?.questionText));
  } else if (questionType === 'image_based' && typeConfig?.imageQuestion) {
    structuredExtra.mode = typeConfig.imageQuestion.interactionMode || '';
  }

  const payload = JSON.stringify({
    subjectId: subjectId ? String(subjectId) : '',
    questionType: String(questionType || ''),
    questionText: normalizeTextForSignature(questionText),
    options: canonicalOptions,
    structuredExtra,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
};

const questionOptionSchema = new mongoose.Schema(
  {
    optionId: {
      type: String,
      required: [true, 'Option ID is required'],
      trim: true,
      maxlength: [40, 'Option ID cannot exceed 40 characters'],
    },
    text: {
      type: String,
      required: [true, 'Option text is required'],
      trim: true,
      minlength: [1, 'Option text cannot be empty'],
      maxlength: [2000, 'Option text cannot exceed 2000 characters'],
    },
    attachmentFileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    order: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
  },
  { _id: false }
);

const blankConfigSchema = new mongoose.Schema(
  {
    blankId:     { type: String, required: true, trim: true, maxlength: 40 },
    label:       { type: String, trim: true, default: '', maxlength: 120 },
    placeholder: { type: String, trim: true, default: '', maxlength: 120 },
  },
  { _id: false }
);

const matchingItemSchema = new mongoose.Schema(
  {
    itemId:           { type: String, required: true, trim: true, maxlength: 40 },
    text:             { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
    attachmentFileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', default: null },
  },
  { _id: false }
);

const matchingConfigSchema = new mongoose.Schema(
  {
    leftItems:           { type: [matchingItemSchema], default: [] },
    rightItems:          { type: [matchingItemSchema], default: [] },
    shuffleRightDefault: { type: Boolean, default: true },
  },
  { _id: false }
);

const orderingItemSchema = new mongoose.Schema(
  {
    itemId: { type: String, required: true, trim: true, maxlength: 40 },
    text:   { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { _id: false }
);

const orderingConfigSchema = new mongoose.Schema(
  {
    items:          { type: [orderingItemSchema], default: [] },
    shuffleDefault: { type: Boolean, default: true },
  },
  { _id: false }
);

const numericalConfigSchema = new mongoose.Schema(
  {
    unit:             { type: String, trim: true, default: '', maxlength: 40 },
    decimalPrecision: { type: Number, default: 2, min: 0, max: 6 },
    allowNegative:    { type: Boolean, default: true },
    step:             { type: Number, default: null, min: 0 },
  },
  { _id: false }
);

const hotspotSchema = new mongoose.Schema(
  {
    hotspotId: { type: String, required: true, trim: true, maxlength: 40 },
    label:     { type: String, required: true, trim: true, maxlength: 80 },
    xPercent:  { type: Number, required: true, min: 0, max: 100 },
    yPercent:  { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false }
);

const imageQuestionConfigSchema = new mongoose.Schema(
  {
    interactionMode: { type: String, enum: IMAGE_INTERACTION_MODES, default: 'single_choice' },
    caption:         { type: String, trim: true, default: '', maxlength: 300 },
    altText:         { type: String, trim: true, default: '', maxlength: 300 },
    hotspots:        { type: [hotspotSchema], default: [] },
  },
  { _id: false }
);

const passageConfigSchema = new mongoose.Schema(
  {
    title:             { type: String, trim: true, default: '', maxlength: 200 },
    passageText:       { type: String, trim: true, default: '', maxlength: 20000 },
    attachmentFileIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'File' }], default: [] },
  },
  { _id: false }
);

const subQuestionSchema = new mongoose.Schema(
  {
    subId:                 { type: String, required: true, trim: true, maxlength: 40 },
    label:                 { type: String, trim: true, default: '', maxlength: 40 },
    questionType:          { type: String, required: true, enum: SUB_QUESTION_TYPES },
    questionText:          { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
    options:               { type: [questionOptionSchema], default: [] },
    blanks:                { type: [blankConfigSchema], default: [] },
    numerical:             { type: numericalConfigSchema, default: undefined },
    minWordCount:          { type: Number, default: null, min: 0, max: 10000 },
    maxWordCount:          { type: Number, default: null, min: 1, max: 20000 },
    marks:                 { type: Number, required: true, min: 0.25, max: 1000 },
    negativeMarks:         { type: Number, default: 0, min: 0, max: 1000 },
    partialMarkingAllowed: { type: Boolean, default: false },
  },
  { _id: false }
);

const typeConfigSchema = new mongoose.Schema(
  {
    shuffleOptionsDefault: { type: Boolean, default: false },
    blankCount:            { type: Number, default: 1, min: 1, max: 20 },
    minWordCount:          { type: Number, default: null, min: 0, max: 10000 },
    maxWordCount:          { type: Number, default: null, min: 1, max: 20000 },
    expectedFormat:        { type: String, trim: true, default: '', maxlength: 120 },
    blanks:                { type: [blankConfigSchema], default: [] },
    matching:              { type: matchingConfigSchema, default: undefined },
    ordering:              { type: orderingConfigSchema, default: undefined },
    numerical:             { type: numericalConfigSchema, default: undefined },
    passage:               { type: passageConfigSchema, default: undefined },
    imageQuestion:         { type: imageQuestionConfigSchema, default: undefined },
    subQuestions:          { type: [subQuestionSchema], default: [] },
  },
  { _id: false }
);

const blankAnswerSchema = new mongoose.Schema(
  {
    blankId:         { type: String, required: true, trim: true, maxlength: 40 },
    acceptedAnswers: { type: [{ type: String, trim: true, maxlength: 500 }], default: [] },
    caseSensitive:   { type: Boolean, default: false },
    trimWhitespace:  { type: Boolean, default: true },
  },
  { _id: false }
);

const matchingPairAnswerSchema = new mongoose.Schema(
  {
    leftId:  { type: String, required: true, trim: true, maxlength: 40 },
    rightId: { type: String, required: true, trim: true, maxlength: 40 },
  },
  { _id: false }
);

const numericalKeySchema = new mongoose.Schema(
  {
    comparisonMode: { type: String, enum: NUMERICAL_COMPARISON_MODES, default: 'exact_tolerance' },
    exactValue:     { type: Number, default: null },
    tolerance:      { type: Number, default: 0, min: 0 },
    minValue:       { type: Number, default: null },
    maxValue:       { type: Number, default: null },
  },
  { _id: false }
);

const subQuestionKeySchema = new mongoose.Schema(
  {
    subId:            { type: String, required: true, trim: true, maxlength: 40 },
    correctOptionIds: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
    acceptedAnswers:  { type: [{ type: String, trim: true, maxlength: 1000 }], default: [] },
    blankAnswers:     { type: [blankAnswerSchema], default: [] },
    caseSensitive:    { type: Boolean, default: false },
    trimWhitespace:   { type: Boolean, default: true },
    numericalKey:     { type: numericalKeySchema, default: undefined },
    sampleAnswer:     { type: String, trim: true, default: '', maxlength: 10000 },
    rubric:           { type: String, trim: true, default: '', maxlength: 5000 },
  },
  { _id: false }
);

const answerKeySchema = new mongoose.Schema(
  {
    correctOptionIds: {
      type: [{ type: String, trim: true, maxlength: 40 }],
      default: [],
    },
    acceptedAnswers: {
      type: [{ type: String, trim: true, maxlength: 1000 }],
      default: [],
    },
    blankAnswers: {
      type: [blankAnswerSchema],
      default: [],
    },
    matchingPairs: {
      type: [matchingPairAnswerSchema],
      default: [],
    },
    correctOrderIds: {
      type: [{ type: String, trim: true, maxlength: 40 }],
      default: [],
    },
    numericalKey: {
      type: numericalKeySchema,
      default: undefined,
    },
    subQuestionKeys: {
      type: [subQuestionKeySchema],
      default: [],
    },
    caseSensitive: {
      type: Boolean,
      default: false,
    },
    trimWhitespace: {
      type: Boolean,
      default: true,
    },
    sampleAnswer: {
      type: String,
      trim: true,
      default: '',
      maxlength: [10000, 'Sample answer cannot exceed 10000 characters'],
    },
    rubric: {
      type: String,
      trim: true,
      default: '',
      maxlength: [5000, 'Rubric cannot exceed 5000 characters'],
    },
  },
  { _id: false }
);

const questionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    branchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Branch',
      default: null,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      default: null,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    chapterNumber: {
      type: Number,
      default: null,
      min: [1, 'Chapter number must be at least 1'],
      max: [999, 'Chapter number cannot exceed 999'],
      validate: {
        validator: (v) => v === null || v === undefined || Number.isInteger(v),
        message: 'Chapter number must be a whole number.',
      },
    },
    chapterTitle: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Chapter title cannot exceed 150 characters'],
    },
    topic: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Topic cannot exceed 150 characters'],
    },
    learningOutcome: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Learning outcome cannot exceed 300 characters'],
    },

    questionType: {
      type: String,
      required: [true, 'Question type is required'],
      enum: QUESTION_TYPES,
    },
    evaluationMethod: {
      type: String,
      enum: Object.values(EVALUATION_METHODS),
      default: EVALUATION_METHODS.AUTO,
    },
    questionText: {
      type: String,
      required: [true, 'Question text is required'],
      trim: true,
      minlength: [3, 'Question text must be at least 3 characters'],
      maxlength: [10000, 'Question text cannot exceed 10000 characters'],
    },
    options: {
      type: [questionOptionSchema],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= MAX_OPTIONS,
        message: `A question can have at most ${MAX_OPTIONS} options.`,
      },
    },
    typeConfig: {
      type: typeConfigSchema,
      default: () => ({}),
    },

    // Protected server-side by default (`select: false`); never returned to students/unauthorized roles.
    answerKey: {
      type: answerKeySchema,
      default: () => ({}),
      select: false,
    },
    explanation: {
      type: String,
      trim: true,
      default: '',
      maxlength: [5000, 'Explanation cannot exceed 5000 characters'],
      select: false,
    },

    difficulty: {
      type: String,
      required: true,
      enum: DIFFICULTY_LEVELS,
      default: 'medium',
    },
    marks: {
      type: Number,
      required: [true, 'Marks are required'],
      min: [0.25, 'Marks must be at least 0.25'],
      max: [1000, 'Marks cannot exceed 1000'],
    },
    negativeMarks: {
      type: Number,
      default: 0,
      min: [0, 'Negative marks cannot be negative'],
      max: [1000, 'Negative marks cannot exceed 1000'],
    },
    partialMarkingAllowed: {
      type: Boolean,
      default: false,
    },

    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= MAX_TAGS,
        message: `A question can have at most ${MAX_TAGS} tags.`,
      },
    },
    attachmentFileIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'File' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= MAX_ATTACHMENTS,
        message: `At most ${MAX_ATTACHMENTS} attachments are allowed per question.`,
      },
    },

    duplicateSignature: {
      type: String,
      default: '',
      index: true,
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(QUESTION_STATUSES),
      default: QUESTION_STATUSES.DRAFT,
    },
    version: {
      type: Number,
      required: true,
      default: 1,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'Version must be an integer.',
      },
    },
    usageCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'usageCount must be an integer.',
      },
    },

    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    clientRequestId: {
      type: String,
      default: null,
      trim: true,
      maxlength: [120, 'clientRequestId cannot exceed 120 characters'],
    },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'questions',
  }
);

const isOptionMode = (questionType, typeConfig) => {
  if (OPTION_BASED_TYPES.has(questionType)) return true;
  if (questionType === 'image_based') {
    const mode = typeConfig?.imageQuestion?.interactionMode;
    return mode === 'single_choice' || mode === 'multiple_choice';
  }
  return false;
};

const validateNumericalKeySpec = (doc, nk, prefix) => {
  if (!nk) {
    doc.invalidate(prefix, 'Numerical answer key configuration is required.');
    return;
  }
  if (nk.comparisonMode === 'range') {
    if (!Number.isFinite(nk.minValue) || !Number.isFinite(nk.maxValue)) {
      doc.invalidate(prefix, 'Numerical range requires finite minValue and maxValue.');
    } else if (nk.minValue > nk.maxValue) {
      doc.invalidate(prefix, 'Numerical range minValue must be <= maxValue.');
    }
  } else {
    if (!Number.isFinite(nk.exactValue)) {
      doc.invalidate(prefix, 'Numerical answer requires a finite exactValue.');
    }
    if (nk.tolerance !== undefined && nk.tolerance !== null && (!Number.isFinite(nk.tolerance) || nk.tolerance < 0)) {
      doc.invalidate(prefix, 'Numerical tolerance must be >= 0.');
    }
  }
};

questionSchema.pre('validate', function enforceQuestionInvariants() {
  if (this.negativeMarks > this.marks) {
    this.invalidate('negativeMarks', 'Negative marks cannot exceed positive marks for a question.');
  }

  if (
    this.typeConfig?.minWordCount !== null &&
    this.typeConfig?.minWordCount !== undefined &&
    this.typeConfig?.maxWordCount !== null &&
    this.typeConfig?.maxWordCount !== undefined
  ) {
    if (this.typeConfig.minWordCount > this.typeConfig.maxWordCount) {
      this.invalidate('typeConfig.maxWordCount', 'Maximum word count must be greater than or equal to minimum word count.');
    }
  }

  if (Array.isArray(this.tags)) {
    this.tags = [...new Set(this.tags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))].slice(0, MAX_TAGS);
  }

  const options = Array.isArray(this.options) ? this.options : [];
  const optionIds = options.map((o) => String(o.optionId || '').trim()).filter(Boolean);
  if (new Set(optionIds).size !== optionIds.length) {
    this.invalidate('options', 'Option IDs must be unique within a question.');
  }

  const optionMode = isOptionMode(this.questionType, this.typeConfig);
  const answerLoaded = this.isModified('answerKey') || this.isNew;

  if (optionMode) {
    if (this.questionType === 'true_false') {
      if (options.length !== 2) this.invalidate('options', 'True/False questions must have exactly 2 options.');
    } else if (options.length < 2) {
      this.invalidate('options', 'Choice questions require at least 2 options.');
    }

    if (answerLoaded) {
      const correct = Array.isArray(this.answerKey?.correctOptionIds)
        ? [...new Set(this.answerKey.correctOptionIds.map((id) => String(id).trim()).filter(Boolean))]
        : [];
      if (this.answerKey) this.answerKey.correctOptionIds = correct;

      const isSingle =
        this.questionType === 'single_choice' ||
        this.questionType === 'true_false' ||
        (this.questionType === 'image_based' && this.typeConfig?.imageQuestion?.interactionMode === 'single_choice');
      if (isSingle && correct.length !== 1) {
        this.invalidate('answerKey.correctOptionIds', 'Exactly 1 correct option must be selected.');
      } else if (!isSingle && correct.length < 1) {
        this.invalidate('answerKey.correctOptionIds', 'At least 1 correct option must be selected.');
      }

      const optionIdSet = new Set(optionIds);
      for (const cid of correct) {
        if (!optionIdSet.has(cid)) {
          this.invalidate('answerKey.correctOptionIds', `Correct option "${cid}" does not match any defined option.`);
          break;
        }
      }
    }
  } else if (options.length > 0) {
    this.invalidate('options', `Question type "${this.questionType}" does not accept top-level MCQ options.`);
  }

  // Advanced question types invariants
  if (OBJECTIVE_TEXT_TYPES.has(this.questionType)) {
    const blanks = this.typeConfig?.blanks || [];
    if (blanks.length > 0) {
      const bIds = blanks.map((b) => String(b.blankId || '').trim()).filter(Boolean);
      if (new Set(bIds).size !== bIds.length) {
        this.invalidate('typeConfig.blanks', 'Blank IDs must be unique.');
      }
      if (answerLoaded) {
        const blankAns = this.answerKey?.blankAnswers || [];
        const ansByBlank = new Map(blankAns.map((a) => [String(a.blankId), a]));
        for (const bid of bIds) {
          const entry = ansByBlank.get(bid);
          if (!entry || !Array.isArray(entry.acceptedAnswers) || entry.acceptedAnswers.filter(Boolean).length < 1) {
            this.invalidate('answerKey.blankAnswers', `Blank "${bid}" requires at least 1 accepted answer.`);
            break;
          }
        }
      }
    } else if (answerLoaded) {
      const accepted = Array.isArray(this.answerKey?.acceptedAnswers)
        ? [...new Set(this.answerKey.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean))]
        : [];
      if (this.answerKey) this.answerKey.acceptedAnswers = accepted;
      if (accepted.length < 1) {
        this.invalidate('answerKey.acceptedAnswers', 'Fill-in-the-blank questions require at least 1 accepted answer.');
      }
    }
  } else if (this.questionType === 'matching') {
    const left = this.typeConfig?.matching?.leftItems || [];
    const right = this.typeConfig?.matching?.rightItems || [];
    if (left.length < 2 || right.length < 2) {
      this.invalidate('typeConfig.matching', 'Matching questions require at least 2 left items and 2 right items.');
    }
    const leftIds = left.map((x) => x.itemId);
    const rightIds = right.map((x) => x.itemId);
    if (new Set(leftIds).size !== leftIds.length || new Set(rightIds).size !== rightIds.length) {
      this.invalidate('typeConfig.matching', 'Matching item IDs must be unique on both sides.');
    }
    if (answerLoaded) {
      const pairs = this.answerKey?.matchingPairs || [];
      const pairByLeft = new Map(pairs.map((p) => [String(p.leftId), String(p.rightId)]));
      const rightSet = new Set(rightIds);
      if (pairs.length !== leftIds.length) {
        this.invalidate('answerKey.matchingPairs', 'Every left item in a matching question must be paired in answerKey.matchingPairs.');
      } else {
        for (const lid of leftIds) {
          const rid = pairByLeft.get(lid);
          if (!rid || !rightSet.has(rid)) {
            this.invalidate('answerKey.matchingPairs', `Left item "${lid}" maps to an invalid right item.`);
            break;
          }
        }
      }
    }
  } else if (this.questionType === 'ordering') {
    const items = this.typeConfig?.ordering?.items || [];
    if (items.length < 2) {
      this.invalidate('typeConfig.ordering', 'Ordering questions require at least 2 sequence items.');
    }
    const itemIds = items.map((x) => x.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
      this.invalidate('typeConfig.ordering', 'Ordering item IDs must be unique.');
    }
    if (answerLoaded) {
      const orderIds = Array.isArray(this.answerKey?.correctOrderIds) ? this.answerKey.correctOrderIds.map(String) : [];
      const itemSet = new Set(itemIds);
      const validPerm =
        orderIds.length === itemIds.length &&
        new Set(orderIds).size === itemIds.length &&
        orderIds.every((id) => itemSet.has(id));
      if (!validPerm) {
        this.invalidate('answerKey.correctOrderIds', 'correctOrderIds must be an exact permutation of ordering item IDs.');
      }
    }
  } else if (this.questionType === 'numerical') {
    if (answerLoaded) {
      validateNumericalKeySpec(this, this.answerKey?.numericalKey, 'answerKey.numericalKey');
    }
  } else if (this.questionType === 'image_based') {
    if (!Array.isArray(this.attachmentFileIds) || this.attachmentFileIds.length < 1) {
      this.invalidate('attachmentFileIds', 'Image-based questions require at least 1 image attachment.');
    }
    const mode = this.typeConfig?.imageQuestion?.interactionMode;
    if (!mode || !IMAGE_INTERACTION_MODES.includes(mode)) {
      this.invalidate('typeConfig.imageQuestion.interactionMode', 'Valid interactionMode is required for image-based questions.');
    } else if (answerLoaded) {
      if (mode === 'numerical') {
        validateNumericalKeySpec(this, this.answerKey?.numericalKey, 'answerKey.numericalKey');
      } else if (mode === 'fill_blank') {
        const acc = Array.isArray(this.answerKey?.acceptedAnswers)
          ? this.answerKey.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean)
          : [];
        if (acc.length < 1) this.invalidate('answerKey.acceptedAnswers', 'Image fill-blank mode requires at least 1 accepted answer.');
      }
    }
  } else if (COMPOSITE_TYPES.has(this.questionType)) {
    const subs = Array.isArray(this.typeConfig?.subQuestions) ? this.typeConfig.subQuestions : [];
    const minCount = this.questionType === 'multi_part' ? 2 : 1;
    if (subs.length < minCount || subs.length > MAX_SUB_QUESTIONS) {
      this.invalidate(
        'typeConfig.subQuestions',
        `${this.questionType} requires between ${minCount} and ${MAX_SUB_QUESTIONS} sub-questions.`
      );
    }
    if (this.questionType === 'passage') {
      const pText = String(this.typeConfig?.passage?.passageText || '').trim();
      if (pText.length < 10) {
        this.invalidate('typeConfig.passage.passageText', 'Passage text must be at least 10 characters.');
      }
    }
    const subIds = subs.map((s) => s.subId);
    if (new Set(subIds).size !== subIds.length) {
      this.invalidate('typeConfig.subQuestions', 'Sub-question IDs must be unique.');
    }
    const keyMap = new Map((this.answerKey?.subQuestionKeys || []).map((k) => [String(k.subId), k]));
    for (const sq of subs) {
      if (sq.negativeMarks > sq.marks) {
        this.invalidate('typeConfig.subQuestions', `Sub-question "${sq.subId}" negativeMarks cannot exceed marks.`);
      }
      if (OPTION_BASED_TYPES.has(sq.questionType)) {
        const sOpts = Array.isArray(sq.options) ? sq.options : [];
        if (sOpts.length < 2) {
          this.invalidate('typeConfig.subQuestions', `Sub-question "${sq.subId}" requires at least 2 options.`);
        }
        if (answerLoaded) {
          const k = keyMap.get(sq.subId);
          const corr = k?.correctOptionIds || [];
          const validIds = new Set(sOpts.map((o) => o.optionId));
          if (corr.length < 1 || corr.some((cid) => !validIds.has(cid))) {
            this.invalidate('answerKey.subQuestionKeys', `Sub-question "${sq.subId}" requires valid correctOptionIds.`);
          }
        }
      } else if (sq.questionType === 'numerical' && answerLoaded) {
        validateNumericalKeySpec(this, keyMap.get(sq.subId)?.numericalKey, 'answerKey.subQuestionKeys');
      } else if (sq.questionType === 'fill_blank' && answerLoaded) {
        const k = keyMap.get(sq.subId);
        const hasSingle = Array.isArray(k?.acceptedAnswers) && k.acceptedAnswers.filter(Boolean).length > 0;
        const hasBlanks = Array.isArray(k?.blankAnswers) && k.blankAnswers.length > 0;
        if (!hasSingle && !hasBlanks) {
          this.invalidate('answerKey.subQuestionKeys', `Fill-blank sub-question "${sq.subId}" requires acceptedAnswers.`);
        }
      }
    }
  }

  // Derive evaluationMethod cleanly
  if (MANUAL_EVALUATION_TYPES.has(this.questionType)) {
    this.evaluationMethod = EVALUATION_METHODS.MANUAL;
  } else if (this.questionType === 'short_answer') {
    const hasAutoAnswers = Array.isArray(this.answerKey?.acceptedAnswers) && this.answerKey.acceptedAnswers.length > 0;
    this.evaluationMethod = hasAutoAnswers ? EVALUATION_METHODS.HYBRID : EVALUATION_METHODS.MANUAL;
  } else if (this.questionType === 'image_based') {
    const mode = this.typeConfig?.imageQuestion?.interactionMode;
    if (mode === 'descriptive') this.evaluationMethod = EVALUATION_METHODS.MANUAL;
    else if (mode === 'short_answer') {
      const hasAuto = Array.isArray(this.answerKey?.acceptedAnswers) && this.answerKey.acceptedAnswers.length > 0;
      this.evaluationMethod = hasAuto ? EVALUATION_METHODS.HYBRID : EVALUATION_METHODS.MANUAL;
    } else {
      this.evaluationMethod = EVALUATION_METHODS.AUTO;
    }
  } else if (COMPOSITE_TYPES.has(this.questionType)) {
    const subs = Array.isArray(this.typeConfig?.subQuestions) ? this.typeConfig.subQuestions : [];
    const allAuto = subs.length > 0 && subs.every((s) => ['single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'numerical'].includes(s.questionType));
    const allManual = subs.length > 0 && subs.every((s) => s.questionType === 'descriptive');
    this.evaluationMethod = allAuto ? EVALUATION_METHODS.AUTO : allManual ? EVALUATION_METHODS.MANUAL : EVALUATION_METHODS.HYBRID;
  } else if (AUTO_ADVANCED_TYPES.has(this.questionType) || OPTION_BASED_TYPES.has(this.questionType) || OBJECTIVE_TEXT_TYPES.has(this.questionType)) {
    this.evaluationMethod = EVALUATION_METHODS.AUTO;
  } else {
    this.evaluationMethod = EVALUATION_METHODS.MANUAL;
  }

  this.duplicateSignature = computeDuplicateSignature({
    subjectId: this.subjectId,
    questionType: this.questionType,
    questionText: this.questionText,
    options: this.options,
    typeConfig: this.typeConfig,
  });
});

/**
 * Strip protected answerKey/explanation unless explicitly permitted server-side.
 */
questionSchema.methods.toSafeJSON = function toSafeJSON({ includeAnswerKey = false } = {}) {
  const plain = typeof this.toObject === 'function' ? this.toObject({ virtuals: false }) : { ...this };
  delete plain.duplicateSignature;
  delete plain.clientRequestId;
  if (!includeAnswerKey) {
    delete plain.answerKey;
    delete plain.explanation;
  }
  return plain;
};

questionSchema.index({ instituteId: 1, status: 1, createdAt: -1 }, { name: 'idx_q_inst_status_created' });
questionSchema.index(
  { instituteId: 1, subjectId: 1, difficulty: 1, questionType: 1, status: 1 },
  { name: 'idx_q_inst_subj_diff_type' }
);
questionSchema.index({ instituteId: 1, courseId: 1, chapterNumber: 1, status: 1 }, { name: 'idx_q_inst_course_ch' });
questionSchema.index({ instituteId: 1, createdBy: 1, status: 1, createdAt: -1 }, { name: 'idx_q_creator' });
questionSchema.index({ instituteId: 1, duplicateSignature: 1, status: 1 }, { name: 'idx_q_duplicate_sig' });
questionSchema.index({ instituteId: 1, tags: 1, status: 1 }, { name: 'idx_q_tags' });
questionSchema.index(
  { questionText: 'text', topic: 'text', chapterTitle: 'text', tags: 'text' },
  { name: 'idx_q_text_search', default_language: 'english' }
);
questionSchema.index(
  { instituteId: 1, createdBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_q_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

questionSchema.plugin(tenantScope);

const Question = mongoose.model('Question', questionSchema);

module.exports = Question;
module.exports.QUESTION_TYPES = QUESTION_TYPES;
module.exports.SUB_QUESTION_TYPES = SUB_QUESTION_TYPES;
module.exports.IMAGE_INTERACTION_MODES = IMAGE_INTERACTION_MODES;
module.exports.NUMERICAL_COMPARISON_MODES = NUMERICAL_COMPARISON_MODES;
module.exports.OPTION_BASED_TYPES = OPTION_BASED_TYPES;
module.exports.OBJECTIVE_TEXT_TYPES = OBJECTIVE_TEXT_TYPES;
module.exports.MANUAL_EVALUATION_TYPES = MANUAL_EVALUATION_TYPES;
module.exports.AUTO_ADVANCED_TYPES = AUTO_ADVANCED_TYPES;
module.exports.COMPOSITE_TYPES = COMPOSITE_TYPES;
module.exports.DIFFICULTY_LEVELS = DIFFICULTY_LEVELS;
module.exports.QUESTION_STATUSES = QUESTION_STATUSES;
module.exports.EVALUATION_METHODS = EVALUATION_METHODS;
module.exports.MAX_OPTIONS = MAX_OPTIONS;
module.exports.MAX_TAGS = MAX_TAGS;
module.exports.MAX_ATTACHMENTS = MAX_ATTACHMENTS;
module.exports.MAX_SUB_QUESTIONS = MAX_SUB_QUESTIONS;
module.exports.computeDuplicateSignature = computeDuplicateSignature;
