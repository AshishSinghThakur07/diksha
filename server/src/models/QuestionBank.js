// server/src/models/QuestionBank.js
// Reusable Question Bank / Collection container (Module 26).
// Questions are linked via QuestionBankItem so the same question can appear across multiple banks without duplication.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const QUESTION_BANK_VISIBILITY = Object.freeze({
  PRIVATE:    'private',
  DEPARTMENT: 'department',
  INSTITUTE:  'institute',
});

const QUESTION_BANK_STATUS = Object.freeze({
  ACTIVE:   'active',
  ARCHIVED: 'archived',
});

const questionBankSchema = new mongoose.Schema(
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

    name: {
      type: String,
      required: [true, 'Question bank name is required'],
      trim: true,
      minlength: [2, 'Question bank name must be at least 2 characters'],
      maxlength: [200, 'Question bank name cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },

    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner ID is required'],
      immutable: true,
    },
    visibility: {
      type: String,
      required: true,
      enum: Object.values(QUESTION_BANK_VISIBILITY),
      default: QUESTION_BANK_VISIBILITY.DEPARTMENT,
    },
    questionCount: {
      type: Number,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'questionCount must be an integer.',
      },
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(QUESTION_BANK_STATUS),
      default: QUESTION_BANK_STATUS.ACTIVE,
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
    collection: 'question_banks',
  }
);

questionBankSchema.index(
  { instituteId: 1, name: 1, ownerId: 1 },
  { unique: true, partialFilterExpression: { status: QUESTION_BANK_STATUS.ACTIVE }, name: 'idx_qb_active_name_owner' }
);
questionBankSchema.index({ instituteId: 1, status: 1, visibility: 1, createdAt: -1 }, { name: 'idx_qb_inst_list' });
questionBankSchema.index({ instituteId: 1, subjectId: 1, status: 1 }, { name: 'idx_qb_subject' });
questionBankSchema.index({ instituteId: 1, ownerId: 1, status: 1 }, { name: 'idx_qb_owner' });
questionBankSchema.index(
  { instituteId: 1, createdBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_qb_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

questionBankSchema.plugin(tenantScope);

const QuestionBank = mongoose.model('QuestionBank', questionBankSchema);

module.exports = QuestionBank;
module.exports.QUESTION_BANK_VISIBILITY = QUESTION_BANK_VISIBILITY;
module.exports.QUESTION_BANK_STATUS = QUESTION_BANK_STATUS;
