// server/src/models/AssignmentSubmission.js
// Student assignment submissions, attempt history, and teacher evaluations (Module 24).
// Uses unique compound index on (instituteId, assignmentId, studentId, attemptNumber) to prevent race-condition duplicates.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');

const SUBMISSION_STATUS = Object.freeze({
  SUBMITTED:              'submitted',
  UNDER_REVIEW:           'under_review',
  EVALUATED:              'evaluated',
  RESUBMISSION_REQUESTED: 'resubmission_requested',
});

const evaluationHistoryEntrySchema = new mongoose.Schema(
  {
    evaluatedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    evaluatedAt:  { type: Date, required: true, default: Date.now },
    marksAwarded: { type: Number, default: null },
    feedback:     { type: String, trim: true, default: '', maxlength: 4000 },
    status:       { type: String, required: true, enum: Object.values(SUBMISSION_STATUS) },
    action:       { type: String, required: true, enum: ['evaluated', 'updated_evaluation', 'resubmission_requested', 'marked_under_review'] },
  },
  { _id: false }
);

const assignmentSubmissionSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Assignment',
      required: [true, 'Assignment ID is required'],
      immutable: true,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
      immutable: true,
    },
    submittedByUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      default: null,
    },
    attemptNumber: {
      type: Number,
      required: true,
      min: 1,
      max: 20,
      validate: {
        validator: Number.isInteger,
        message: 'Attempt number must be an integer.',
      },
    },
    submissionType: {
      type: String,
      required: true,
      enum: ['file', 'text', 'file_and_text'],
    },
    textResponse: {
      type: String,
      trim: true,
      default: '',
      maxlength: 50000,
    },
    fileIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'File' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 10,
        message: 'At most 10 submission files are allowed.',
      },
    },
    submittedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    isLate: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      required: true,
      enum: Object.values(SUBMISSION_STATUS),
      default: SUBMISSION_STATUS.SUBMITTED,
    },

    evaluatedAt:          { type: Date, default: null },
    evaluatedBy:          { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    marksAwarded:         { type: Number, default: null, min: [0, 'Marks cannot be negative'] },
    teacherFeedback:      { type: String, trim: true, default: '', maxlength: 4000 },
    resubmissionRequested:{ type: Boolean, default: false },
    resubmissionReason:   { type: String, trim: true, default: '', maxlength: 2000 },
    previousSubmissionId: { type: mongoose.Schema.Types.ObjectId, ref: 'AssignmentSubmission', default: null },
    evaluationHistory:    { type: [evaluationHistoryEntrySchema], default: [] },

    clientRequestId: { type: String, default: null, trim: true, maxlength: 120 },
  },
  {
    timestamps: true,
    collection: 'assignment_submissions',
  }
);

assignmentSubmissionSchema.pre('validate', function enforceSubmissionPayload() {
  const hasText = Boolean(this.textResponse && this.textResponse.trim().length > 0);
  const hasFiles = Array.isArray(this.fileIds) && this.fileIds.length > 0;
  if (this.submissionType === 'text' && !hasText) {
    this.invalidate('textResponse', 'Text response is required for text submissions.');
  }
  if (this.submissionType === 'file' && !hasFiles) {
    this.invalidate('fileIds', 'At least one uploaded file is required for file submissions.');
  }
  if (this.submissionType === 'file_and_text' && (!hasText || !hasFiles)) {
    this.invalidate('submissionType', 'Both file(s) and text response are required for file_and_text submissions.');
  }
});

assignmentSubmissionSchema.index(
  { instituteId: 1, assignmentId: 1, studentId: 1, attemptNumber: 1 },
  { unique: true, name: 'idx_sub_unique_attempt' }
);
assignmentSubmissionSchema.index(
  { instituteId: 1, assignmentId: 1, status: 1, submittedAt: -1 },
  { name: 'idx_sub_asg_status' }
);
assignmentSubmissionSchema.index(
  { instituteId: 1, studentId: 1, submittedAt: -1 },
  { name: 'idx_sub_student_date' }
);
assignmentSubmissionSchema.index(
  { instituteId: 1, assignmentId: 1, studentId: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_sub_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

assignmentSubmissionSchema.plugin(tenantScope);

const AssignmentSubmission = mongoose.model('AssignmentSubmission', assignmentSubmissionSchema);

module.exports = AssignmentSubmission;
module.exports.SUBMISSION_STATUS = SUBMISSION_STATUS;
