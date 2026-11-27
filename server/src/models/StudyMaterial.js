// server/src/models/StudyMaterial.js
// Centralized tenant-scoped academic Study Material schema (Module 22).
// Integrates with AcademicSession, Course, Subject, CourseSubject, Batch, Student, Branch, User, and Module 21 File.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const MATERIAL_STATUS = Object.freeze({
  DRAFT:     'draft',
  SCHEDULED: 'scheduled',
  PUBLISHED: 'published',
  ARCHIVED:  'archived',
  DELETED:   'deleted',
});

const MATERIAL_TYPES = Object.freeze({
  FILE:          'file',
  EXTERNAL_LINK: 'external_link',
  VIDEO_LINK:    'video_link',
});

const AUDIENCE_TYPES = Object.freeze({
  INSTITUTE:        'institute',
  ACADEMIC_SESSION: 'academic_session',
  COURSE:           'course',
  SUBJECT:          'subject',
  BATCHES:          'batches',
  STUDENTS:         'students',
});

const DIFFICULTY_LEVELS = Object.freeze(['all', 'beginner', 'intermediate', 'advanced']);
const MATERIAL_LANGUAGES = Object.freeze(['en', 'hi', 'other']);

const DEFAULT_STUDY_MATERIAL_CATEGORIES = Object.freeze([
  'Class Notes',
  'Chapter Notes',
  'PDF Notes',
  'Worksheets',
  'Assignments Reference',
  'Practice Questions',
  'Previous Year Papers',
  'Important Questions',
  'Presentations',
  'Diagrams',
  'Reference Books',
  'Video Resources',
  'External Resources',
  'Other',
]);

/**
 * Validate and normalize an external HTTP(S) learning URL.
 * Rejects javascript:, data:, vbscript:, file:, malformed URLs, and URLs with embedded credentials.
 */
const normalizeExternalUrl = (rawUrl) => {
  if (typeof rawUrl !== 'string') return { valid: false, reason: 'External URL must be a string.' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2000) {
    return { valid: false, reason: 'External URL must be between 1 and 2000 characters.' };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'External URL is not a valid URL.' };
  }
  const protocol = parsed.protocol.toLowerCase();
  if (protocol !== 'http:' && protocol !== 'https:') {
    return { valid: false, reason: 'Only http:// and https:// URLs are allowed for external learning resources.' };
  }
  if (!parsed.hostname || parsed.username || parsed.password) {
    return { valid: false, reason: 'External URL must specify a valid hostname without embedded credentials.' };
  }
  return { valid: true, url: parsed.toString() };
};

const studyMaterialSchema = new mongoose.Schema(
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

    category: {
      type: String,
      required: [true, 'Material category is required'],
      trim: true,
      minlength: [2, 'Category must be at least 2 characters'],
      maxlength: [80, 'Category cannot exceed 80 characters'],
      default: 'Class Notes',
    },
    title: {
      type: String,
      required: [true, 'Material title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [2000, 'Description cannot exceed 2000 characters'],
    },

    materialType: {
      type: String,
      required: true,
      enum: Object.values(MATERIAL_TYPES),
      default: MATERIAL_TYPES.FILE,
    },
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'File',
      default: null,
    },
    externalUrl: {
      type: String,
      trim: true,
      default: null,
      maxlength: [2000, 'External URL cannot exceed 2000 characters'],
      validate: {
        validator: (v) => v === null || v === undefined || v === '' || normalizeExternalUrl(v).valid,
        message: 'externalUrl must be a safe http:// or https:// URL without credentials.',
      },
    },

    audienceType: {
      type: String,
      required: true,
      enum: Object.values(AUDIENCE_TYPES),
      default: AUDIENCE_TYPES.INSTITUTE,
    },
    batchIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Batch' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 100,
        message: 'A material can target at most 100 batches.',
      },
    },
    studentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 200,
        message: 'A material can target at most 200 explicit students.',
      },
    },
    parentVisible: {
      type: Boolean,
      default: false,
    },

    tags: {
      type: [{ type: String, trim: true, lowercase: true, maxlength: 40 }],
      default: [],
      validate: {
        validator: (v) => Array.isArray(v) && v.length <= 15,
        message: 'A material can have at most 15 tags.',
      },
    },
    language: {
      type: String,
      enum: MATERIAL_LANGUAGES,
      default: 'en',
    },
    difficultyLevel: {
      type: String,
      enum: DIFFICULTY_LEVELS,
      default: 'all',
    },

    status: {
      type: String,
      required: true,
      enum: Object.values(MATERIAL_STATUS),
      default: MATERIAL_STATUS.DRAFT,
    },
    scheduledAt: { type: Date, default: null },
    publishedAt: { type: Date, default: null },
    archivedAt:  { type: Date, default: null },
    archivedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    deletedAt:   { type: Date, default: null },
    deletedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    clientRequestId: {
      type: String,
      default: null,
      trim: true,
      maxlength: 120,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'study_materials',
  }
);

studyMaterialSchema.pre('validate', function enforceMaterialInvariants() {
  // Normalize resource payload by materialType
  if (this.materialType === MATERIAL_TYPES.FILE) {
    if (!this.fileId) {
      this.invalidate('fileId', 'A Module 21 file reference (fileId) is required for file-backed study materials.');
    }
    this.externalUrl = null;
  } else {
    if (!this.externalUrl) {
      this.invalidate('externalUrl', 'An http:// or https:// externalUrl is required for external/video study materials.');
    } else {
      const normalized = normalizeExternalUrl(this.externalUrl);
      if (!normalized.valid) {
        this.invalidate('externalUrl', normalized.reason);
      } else {
        this.externalUrl = normalized.url;
      }
    }
    this.fileId = null;
  }

  // Audience consistency invariants
  if (this.audienceType === AUDIENCE_TYPES.ACADEMIC_SESSION && !this.academicSessionId) {
    this.invalidate('academicSessionId', 'academicSessionId is required when audienceType is academic_session.');
  }
  if (this.audienceType === AUDIENCE_TYPES.COURSE && !this.courseId) {
    this.invalidate('courseId', 'courseId is required when audienceType is course.');
  }
  if (this.audienceType === AUDIENCE_TYPES.SUBJECT && !this.subjectId) {
    this.invalidate('subjectId', 'subjectId is required when audienceType is subject.');
  }
  if (this.audienceType === AUDIENCE_TYPES.BATCHES && (!Array.isArray(this.batchIds) || this.batchIds.length === 0)) {
    this.invalidate('batchIds', 'At least one batch must be selected when audienceType is batches.');
  }
  if (this.audienceType === AUDIENCE_TYPES.STUDENTS && (!Array.isArray(this.studentIds) || this.studentIds.length === 0)) {
    this.invalidate('studentIds', 'At least one student must be selected when audienceType is students.');
  }

  // Scheduling invariant
  if (this.status === MATERIAL_STATUS.SCHEDULED && !this.scheduledAt) {
    this.invalidate('scheduledAt', 'scheduledAt timestamp is required when status is scheduled.');
  }

  // Deduplicate tags safely
  if (Array.isArray(this.tags)) {
    const cleaned = [...new Set(this.tags.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean))];
    this.tags = cleaned.slice(0, 15);
  }
});

// ─── Indexes ───────────────────────────────────────────────────────────────────
studyMaterialSchema.index(
  { instituteId: 1, status: 1, publishedAt: -1, createdAt: -1 },
  { name: 'idx_mat_inst_status_pub' }
);
studyMaterialSchema.index(
  { instituteId: 1, subjectId: 1, status: 1, chapterNumber: 1, publishedAt: -1 },
  { name: 'idx_mat_inst_subject' }
);
studyMaterialSchema.index(
  { instituteId: 1, courseId: 1, status: 1, publishedAt: -1 },
  { name: 'idx_mat_inst_course' }
);
studyMaterialSchema.index(
  { instituteId: 1, batchIds: 1, status: 1, publishedAt: -1 },
  { name: 'idx_mat_inst_batch' }
);
studyMaterialSchema.index(
  { instituteId: 1, academicSessionId: 1, status: 1, publishedAt: -1 },
  { name: 'idx_mat_inst_session' }
);
studyMaterialSchema.index(
  { instituteId: 1, category: 1, status: 1, publishedAt: -1 },
  { name: 'idx_mat_inst_category' }
);
studyMaterialSchema.index(
  { instituteId: 1, createdBy: 1, status: 1, createdAt: -1 },
  { name: 'idx_mat_creator' }
);
studyMaterialSchema.index(
  { status: 1, scheduledAt: 1 },
  { name: 'idx_mat_scheduled' }
);
studyMaterialSchema.index(
  { instituteId: 1, createdBy: 1, clientRequestId: 1 },
  {
    unique: true,
    name: 'idx_mat_idempotency',
    partialFilterExpression: { clientRequestId: { $type: 'string' } },
  }
);

studyMaterialSchema.plugin(tenantScope);

const StudyMaterial = mongoose.model('StudyMaterial', studyMaterialSchema);

module.exports = StudyMaterial;
module.exports.MATERIAL_STATUS = MATERIAL_STATUS;
module.exports.MATERIAL_TYPES = MATERIAL_TYPES;
module.exports.AUDIENCE_TYPES = AUDIENCE_TYPES;
module.exports.DIFFICULTY_LEVELS = DIFFICULTY_LEVELS;
module.exports.MATERIAL_LANGUAGES = MATERIAL_LANGUAGES;
module.exports.DEFAULT_STUDY_MATERIAL_CATEGORIES = DEFAULT_STUDY_MATERIAL_CATEGORIES;
module.exports.normalizeExternalUrl = normalizeExternalUrl;
