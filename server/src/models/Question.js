// server/src/models/Question.js
// Centralized tenant-scoped Question model for DIKSHA Question Bank (Module 26).
// Designed for clean extensibility in Module 27 (MCQ Engine) and Module 28 (Advanced Question Types).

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
]);

const OPTION_BASED_TYPES = new Set(['single_choice', 'multiple_choice', 'true_false']);
const OBJECTIVE_TEXT_TYPES = new Set(['fill_blank']);
const MANUAL_EVALUATION_TYPES = new Set(['long_answer', 'subjective']);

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

const normalizeTextForSignature = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const computeDuplicateSignature = ({ subjectId, questionType, questionText, options = [] }) => {
  const canonicalOptions = Array.isArray(options)
    ? options
        .map((o) => normalizeTextForSignature(o?.text || ''))
        .filter(Boolean)
        .sort()
    : [];
  const payload = JSON.stringify({
    subjectId: subjectId ? String(subjectId) : '',
    questionType: String(questionType || ''),
    questionText: normalizeTextForSignature(questionText),
    options: canonicalOptions,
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

const typeConfigSchema = new mongoose.Schema(
  {
    shuffleOptionsDefault: { type: Boolean, default: false },
    blankCount:            { type: Number, default: 1, min: 1, max: 20 },
    minWordCount:          { type: Number, default: null, min: 0, max: 10000 },
    maxWordCount:          { type: Number, default: null, min: 1, max: 20000 },
    expectedFormat:        { type: String, trim: true, default: '', maxlength: 120 },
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

  // Deduplicate tags cleanly
  if (Array.isArray(this.tags)) {
    this.tags = [...new Set(this.tags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))].slice(0, MAX_TAGS);
  }

  // Derive default evaluation method cleanly if not explicitly hybrid
  if (MANUAL_EVALUATION_TYPES.has(this.questionType)) {
    this.evaluationMethod = EVALUATION_METHODS.MANUAL;
  } else if (this.questionType === 'short_answer') {
    const hasAutoAnswers = Array.isArray(this.answerKey?.acceptedAnswers) && this.answerKey.acceptedAnswers.length > 0;
    this.evaluationMethod = hasAutoAnswers ? EVALUATION_METHODS.HYBRID : EVALUATION_METHODS.MANUAL;
  } else {
    this.evaluationMethod = EVALUATION_METHODS.AUTO;
  }

  // Validate options & answerKey invariants when answerKey is loaded/modified
  const options = Array.isArray(this.options) ? this.options : [];
  const optionIds = options.map((o) => String(o.optionId || '').trim()).filter(Boolean);
  if (new Set(optionIds).size !== optionIds.length) {
    this.invalidate('options', 'Option IDs must be unique within a question.');
  }

  if (OPTION_BASED_TYPES.has(this.questionType)) {
    if (this.questionType === 'true_false') {
      if (options.length !== 2) {
        this.invalidate('options', 'True/False questions must have exactly 2 options.');
      }
    } else if (options.length < 2) {
      this.invalidate('options', 'Choice questions require at least 2 options.');
    }

    if (this.isModified('answerKey') || this.isNew) {
      const correct = Array.isArray(this.answerKey?.correctOptionIds)
        ? [...new Set(this.answerKey.correctOptionIds.map((id) => String(id).trim()).filter(Boolean))]
        : [];
      if (this.answerKey) {
        this.answerKey.correctOptionIds = correct;
      }
      if (this.questionType === 'single_choice' || this.questionType === 'true_false') {
        if (correct.length !== 1) {
          this.invalidate('answerKey.correctOptionIds', 'Exactly 1 correct option must be selected.');
        }
      } else if (this.questionType === 'multiple_choice') {
        if (correct.length < 1) {
          this.invalidate('answerKey.correctOptionIds', 'At least 1 correct option must be selected.');
        }
      }
      const optionIdSet = new Set(optionIds);
      for (const cid of correct) {
        if (!optionIdSet.has(cid)) {
          this.invalidate('answerKey.correctOptionIds', `Correct option "${cid}" does not match any defined option.`);
          break;
        }
      }
    }
  } else {
    // Non-option types must not keep stale MCQ options
    if (options.length > 0) {
      this.invalidate('options', `Question type "${this.questionType}" does not accept MCQ options.`);
    }
    if ((this.isModified('answerKey') || this.isNew) && OBJECTIVE_TEXT_TYPES.has(this.questionType)) {
      const accepted = Array.isArray(this.answerKey?.acceptedAnswers)
        ? [...new Set(this.answerKey.acceptedAnswers.map((a) => String(a || '').trim()).filter(Boolean))]
        : [];
      if (this.answerKey) {
        this.answerKey.acceptedAnswers = accepted;
      }
      if (accepted.length < 1) {
        this.invalidate('answerKey.acceptedAnswers', 'Fill-in-the-blank questions require at least 1 accepted answer.');
      }
    }
  }

  this.duplicateSignature = computeDuplicateSignature({
    subjectId: this.subjectId,
    questionType: this.questionType,
    questionText: this.questionText,
    options: this.options,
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
module.exports.OPTION_BASED_TYPES = OPTION_BASED_TYPES;
module.exports.OBJECTIVE_TEXT_TYPES = OBJECTIVE_TEXT_TYPES;
module.exports.MANUAL_EVALUATION_TYPES = MANUAL_EVALUATION_TYPES;
module.exports.DIFFICULTY_LEVELS = DIFFICULTY_LEVELS;
module.exports.QUESTION_STATUSES = QUESTION_STATUSES;
module.exports.EVALUATION_METHODS = EVALUATION_METHODS;
module.exports.MAX_OPTIONS = MAX_OPTIONS;
module.exports.MAX_TAGS = MAX_TAGS;
module.exports.MAX_ATTACHMENTS = MAX_ATTACHMENTS;
module.exports.computeDuplicateSignature = computeDuplicateSignature;
