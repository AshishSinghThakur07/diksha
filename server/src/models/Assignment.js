// server/src/models/Assignment.js
// Centralized tenant-scoped Assignment schema (Module 24).
// Integrates with AcademicSession, Course, Subject, Batch, Student, Branch, User, StudyMaterial, and Module 21 File.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const ASSIGNMENT_STATUS = Object.freeze({
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  CLOSED:    'closed',
  ARCHIVED:  'archived',
  DELETED:   'deleted',
});

const ASSIGNMENT_TYPES = Object.freeze([
  'homework',
  'classwork',
  'project',
  'worksheet',
  'practical',
  'research',
  'reading_task',
  'written_assignment',
  'other',
]);

const DIFFICULTY_LEVELS = Object.freeze(['all', 'beginner', 'intermediate', 'advanced']);
const SUBMISSION_TYPES = Object.freeze(['file', 'text', 'file_and_text']);
const ALLOWED_SUBMISSION_EXTENSIONS = Object.freeze([
  'pdf',
  'doc',
  'docx',
  'ppt',
  'pptx',
  'xls',
  'xlsx',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'txt',
  'csv',
]);

const assignmentSchema = new mongoose.Schema(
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
      min: 1,
      max: 999,
      validate: {
        validator: (v) => v === null || v === undefined || Number.isInteger(v),
        message: 'Chapter number must be an integer.',
      },
    },
    chapterTitle: { type: String, trim: true, default: '', maxlength: 150 },
    topic:        { type: String, trim: true, default: '', maxlength: 150 },

    title: {
      type: String,
      required: [true, 'Assignment title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description:  { type: String, trim: true, default: '', maxlength: 3000 },
    instructions: { type: String, trim: true, default: '', maxlength: 8000 },

    assignmentType: {
      type: String,
      required: true,
      enum: ASSIGNMENT_TYPES,
      default: 'homework',
    },
    difficultyLevel: {
      type: String,
      enum: DIFFICULTY_LEVELS,
      default: 'all',
    },

    batchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 100,
        message: 'An assignment can target at most 100 batches.',
      },
    },
    studentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 200,
        message: 'An assignment can target at most 200 explicit students.',
      },
    },

    referenceFileIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'File' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 10,
        message: 'At most 10 reference files are allowed.',
      },
    },
    referenceMaterialIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'StudyMaterial' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 10,
        message: 'At most 10 study material references are allowed.',
      },
    },

    maximumMarks: {
      type: Number,
      required: [true, 'Maximum marks are required'],
      min: [1, 'Maximum marks must be at least 1'],
      max: [10000, 'Maximum marks cannot exceed 10000'],
    },
    passingMarks: {
      type: Number,
      default: null,
      min: [0, 'Passing marks cannot be negative'],
    },

    availableFrom: { type: Date, default: null },
    dueAt:         { type: Date, required: [true, 'Due date is required'] },

    allowLateSubmission: { type: Boolean, default: false },
    allowResubmission:    { type: Boolean, default: false },
    maximumAttempts: {
      type: Number,
      default: 1,
      min: [1, 'Maximum attempts must be at least 1'],
      max: [20, 'Maximum attempts cannot exceed 20'],
      validate: {
        validator: Number.isInteger,
        message: 'Maximum attempts must be a whole number.',
      },
    },
    allowedSubmissionTypes: {
      type: [{ type: String, enum: SUBMISSION_TYPES }],
      default: ['file', 'text', 'file_and_text'],
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'At least one submission type must be allowed.',
      },
    },
    allowedFileTypes: {
      type: [{ type: String, trim: true, lowercase: true, enum: ALLOWED_SUBMISSION_EXTENSIONS }],
      default: ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'webp'],
    },
    maximumFileCount: {
      type: Number,
      default: 5,
      min: 1,
      max: 10,
      validate: {
        validator: Number.isInteger,
        message: 'maximumFileCount must be a whole number.',
      },
    },
    maximumTextLength: {
      type: Number,
      default: 10000,
      min: 100,
      max: 50000,
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(ASSIGNMENT_STATUS),
      default: ASSIGNMENT_STATUS.DRAFT,
    },
    scheduledAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    closedAt:    { type: Date, default: null },
    archivedAt:  { type: Date, default: null },
    archivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt:   { type: Date, default: null },
    deletedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    clientRequestId: { type: String, default: null, trim: true, maxlength: 120 },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'assignments',
  }
);

assignmentSchema.pre('validate', function enforceAssignmentInvariants() {
  if (this.passingMarks !== null && this.passingMarks !== undefined && this.passingMarks > this.maximumMarks) {
    this.invalidate('passingMarks', 'Passing marks cannot exceed maximum marks.');
  }
  if (this.availableFrom && this.dueAt && new Date(this.dueAt) <= new Date(this.availableFrom)) {
    this.invalidate('dueAt', 'Due date must be after start/availableFrom time.');
  }
  if (this.status === ASSIGNMENT_STATUS.SCHEDULED && !this.scheduledAt) {
    this.invalidate('scheduledAt', 'scheduledAt timestamp is required when status is scheduled.');
  }
  if ((!Array.isArray(this.batchIds) || this.batchIds.length === 0) && (!Array.isArray(this.studentIds) || this.studentIds.length === 0)) {
    this.invalidate('batchIds', 'At least one batch or target student must be assigned.');
  }
});

assignmentSchema.index({ instituteId: 1, status: 1, dueAt: 1 }, { name: 'idx_asg_inst_status_due' });
assignmentSchema.index({ instituteId: 1, batchIds: 1, status: 1, dueAt: 1 }, { name: 'idx_asg_inst_batch_due' });
assignmentSchema.index({ instituteId: 1, subjectId: 1, status: 1, dueAt: 1 }, { name: 'idx_asg_inst_subject' });
assignmentSchema.index({ instituteId: 1, createdBy: 1, status: 1, createdAt: -1 }, { name: 'idx_asg_creator' });
assignmentSchema.index({ status: 1, scheduledAt: 1 }, { name: 'idx_asg_scheduled' });
assignmentSchema.index(
  { instituteId: 1, createdBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_asg_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

assignmentSchema.plugin(tenantScope);

const Assignment = mongoose.model('Assignment', assignmentSchema);

module.exports = Assignment;
module.exports.ASSIGNMENT_STATUS = ASSIGNMENT_STATUS;
module.exports.ASSIGNMENT_TYPES = ASSIGNMENT_TYPES;
module.exports.DIFFICULTY_LEVELS = DIFFICULTY_LEVELS;
module.exports.SUBMISSION_TYPES = SUBMISSION_TYPES;
module.exports.ALLOWED_SUBMISSION_EXTENSIONS = ALLOWED_SUBMISSION_EXTENSIONS;
