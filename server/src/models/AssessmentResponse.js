// server/src/models/AssessmentResponse.js
// Persistent, idempotent Question Response storage for Student Assessment Attempts (Module 30).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { QUESTION_TYPES } = require('./Question');
const { MCQ_RESPONSE_STATUSES } = require('../services/mcq/mcqContracts');
const { RESPONSE_FORMAT_VERSION } = require('../services/questions/advancedQuestionContracts');

const VALID_RESPONSE_STATUSES = Object.freeze(Object.values(MCQ_RESPONSE_STATUSES));

const responsePayloadSchema = new mongoose.Schema(
  {
    selectedOptionIds: { type: [String], default: [] },
    textResponse:      { type: String, default: '', maxlength: 20000 },
    blankResponses:    { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    matchingPairs:     { type: [{ leftId: String, rightId: String, _id: false }], default: [] },
    orderedIds:        { type: [String], default: [] },
    numericalValue:    { type: mongoose.Schema.Types.Mixed, default: null },
    subResponses:      { type: mongoose.Schema.Types.Mixed, default: () => ({}) },
    attachmentFileIds: { type: [mongoose.Schema.Types.ObjectId], default: [] },
  },
  { _id: false }
);

const assessmentResponseSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AssessmentAttempt',
      required: [true, 'Attempt ID is required'],
      immutable: true,
    },
    assessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assessment',
      required: [true, 'Assessment ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    questionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Question',
      required: [true, 'Question ID is required'],
      immutable: true,
    },
    questionVersion: {
      type: Number,
      required: true,
      min: 1,
      default: 1,
    },
    questionType: {
      type: String,
      required: true,
      enum: QUESTION_TYPES,
    },
    order: {
      type: Number,
      required: true,
      min: 1,
    },
    responseFormatVersion: {
      type: String,
      default: RESPONSE_FORMAT_VERSION,
      immutable: true,
    },
    responsePayload: {
      type: responsePayloadSchema,
      default: () => ({}),
    },
    responseStatus: {
      type: String,
      enum: VALID_RESPONSE_STATUSES,
      default: MCQ_RESPONSE_STATUSES.NOT_VISITED,
    },
    isAnswered:      { type: Boolean, default: false },
    markedForReview: { type: Boolean, default: false },
    lockedByReview:  { type: Boolean, default: false },
    revision:        { type: Number, default: 1, min: 1 },
    clientSaveId:    { type: String, trim: true, default: '', maxlength: 120 },
    savedAt:         { type: Date, default: () => new Date() },
    timeSpentSeconds: { type: Number, default: 0, min: 0, max: 86400 },
  },
  {
    timestamps: true,
    collection: 'assessment_responses',
  }
);

assessmentResponseSchema.index(
  { instituteId: 1, attemptId: 1, questionId: 1 },
  { unique: true, name: 'idx_resp_attempt_question_unique' }
);
assessmentResponseSchema.index(
  { instituteId: 1, attemptId: 1, order: 1 },
  { name: 'idx_resp_attempt_order' }
);

assessmentResponseSchema.plugin(tenantScope);

const AssessmentResponse = mongoose.model('AssessmentResponse', assessmentResponseSchema);

module.exports = AssessmentResponse;
module.exports.VALID_RESPONSE_STATUSES = VALID_RESPONSE_STATUSES;
