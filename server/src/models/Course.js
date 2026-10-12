// server/src/models/Course.js
// A COURSE is a reusable catalog entry owned by an institute (e.g. "JEE Foundation", "Spoken English").
// It is a DEFINITION, not a running offering: no dates, no batch, no tutor, no enrolled students. Those
// concepts belong to later modules (12 Batch Management, 14 Academic Session Management) that will
// reference a course by id once they exist — see docs/modules/module-13/ARCHITECTURE.md.
//
// Isolation: `instituteId` is required + immutable and the tenantScope plugin makes every query declare
// its tenant (see utils/schema/tenantScope.js). A course is NOT branch-scoped: the catalog is shared
// across every branch of the institute (mirrors how Plan/Institute-level concepts are not re-scoped per
// branch); a specific branch's offering of a course is a later module's concern, not this one's.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const COURSE_STATUS = Object.freeze({
  ACTIVE:   'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
});

const COURSE_LEVELS = Object.freeze(['beginner', 'intermediate', 'advanced', 'foundation', 'other']);

// 1-20 chars, upper-case letters/digits, hyphens allowed inside (not at the ends). e.g. JEE-FOUND, NEET01
const COURSE_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9-]{0,18}[A-Z0-9])?$/;

const courseSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },

    name: {
      type: String,
      required: [true, 'Course name is required'],
      trim: true,
      minlength: [2, 'Course name must be at least 2 characters'],
      maxlength: [200, 'Course name cannot exceed 200 characters'],
    },
    courseCode: {
      type: String,
      required: [true, 'Course code is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Course code cannot exceed 20 characters'],
      validate: {
        validator: (v) => COURSE_CODE_REGEX.test(v),
        message: 'Course code must be 1-20 characters: letters or digits, with hyphens allowed inside.',
      },
    },
    description: { type: String, trim: true, default: '', maxlength: [2000, 'Description cannot exceed 2000 characters'] },
    level:    { type: String, enum: [...COURSE_LEVELS, null], default: null },
    // Free-text duration ("6 months", "40 hours") — the catalog does not model a calendar; a session-specific
    // schedule belongs to Module 14 once it exists.
    duration: { type: String, trim: true, default: '', maxlength: [50, 'Duration cannot exceed 50 characters'] },

    status: { type: String, enum: Object.values(COURSE_STATUS), default: COURSE_STATUS.ACTIVE },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'courses',
  }
);

// One course code per institute.
courseSchema.index({ instituteId: 1, courseCode: 1 }, { unique: true, name: 'idx_course_institute_code_unique' });
// Default list / status filter / name search.
courseSchema.index({ instituteId: 1, status: 1, name: 1 }, { name: 'idx_course_institute_list' });
courseSchema.index({ instituteId: 1, name: 'text', description: 'text' }, { name: 'idx_course_institute_text' });

courseSchema.plugin(tenantScope);

const Course = mongoose.model('Course', courseSchema);

module.exports = Course;
module.exports.COURSE_STATUS = COURSE_STATUS;
module.exports.COURSE_LEVELS = COURSE_LEVELS;
module.exports.COURSE_CODE_REGEX = COURSE_CODE_REGEX;
