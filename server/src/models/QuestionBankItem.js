// server/src/models/QuestionBankItem.js
// Scalable M:N join associating Questions with QuestionBanks without duplicating Question documents (Module 26).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const questionBankItemSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    questionBankId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'QuestionBank',
      required: [true, 'Question Bank ID is required'],
      immutable: true,
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: [true, 'Question ID is required'],
      immutable: true,
    },
    order: {
      type: Number,
      default: 1,
      min: 1,
      max: 100000,
      validate: {
        validator: Number.isInteger,
        message: 'Order must be an integer.',
      },
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    addedAt: {
      type: Date,
      required: true,
      default: () => new Date(),
    },
  },
  {
    timestamps: false,
    collection: 'question_bank_items',
  }
);

questionBankItemSchema.index(
  { instituteId: 1, questionBankId: 1, questionId: 1 },
  { unique: true, name: 'idx_qbi_unique' }
);
questionBankItemSchema.index(
  { instituteId: 1, questionBankId: 1, order: 1, addedAt: 1 },
  { name: 'idx_qbi_bank_order' }
);
questionBankItemSchema.index(
  { instituteId: 1, questionId: 1 },
  { name: 'idx_qbi_question_lookup' }
);

questionBankItemSchema.plugin(tenantScope);

const QuestionBankItem = mongoose.model('QuestionBankItem', questionBankItemSchema);

module.exports = QuestionBankItem;
