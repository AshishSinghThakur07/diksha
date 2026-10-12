// server/src/models/Subject.js
// A SUBJECT is a reusable catalog entry owned by an institute (e.g. "Physics", "Algebra"), attachable to
// any number of Courses through CourseSubject. Like Course, it is a definition only: no timetable, no
// tutor, no enrolled students.
//
// Ownership: inspected before building this (per the Sprint 1 instructions) — there is no existing
// "global / shared catalog" concept anywhere in the codebase (Plan is platform-owned and global, but that
// pattern does not fit a subject, which institutes name and code themselves, e.g. two institutes may both
// have a subject called "Physics" with different codes or notes). Subjects therefore follow the SAME
// per-institute ownership model as Course, Branch and Student: `instituteId` required + immutable, scoped
// by the tenantScope plugin. This is documented as a deliberate choice in docs/modules/module-13/DATA_MODEL.md
// rather than invented silently.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const SUBJECT_STATUS = Object.freeze({
  ACTIVE:   'active',
  INACTIVE: 'inactive',
  ARCHIVED: 'archived',
});

// 1-20 chars, upper-case letters/digits, hyphens allowed inside (not at the ends). e.g. PHY, MATH-ALG
const SUBJECT_CODE_REGEX = /^[A-Z0-9](?:[A-Z0-9-]{0,18}[A-Z0-9])?$/;

const subjectSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },

    name: {
      type: String,
      required: [true, 'Subject name is required'],
      trim: true,
      minlength: [2, 'Subject name must be at least 2 characters'],
      maxlength: [200, 'Subject name cannot exceed 200 characters'],
    },
    subjectCode: {
      type: String,
      required: [true, 'Subject code is required'],
      trim: true,
      uppercase: true,
      maxlength: [20, 'Subject code cannot exceed 20 characters'],
      validate: {
        validator: (v) => SUBJECT_CODE_REGEX.test(v),
        message: 'Subject code must be 1-20 characters: letters or digits, with hyphens allowed inside.',
      },
    },
    description: { type: String, trim: true, default: '', maxlength: [2000, 'Description cannot exceed 2000 characters'] },

    status: { type: String, enum: Object.values(SUBJECT_STATUS), default: SUBJECT_STATUS.ACTIVE },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'subjects',
  }
);

subjectSchema.index({ instituteId: 1, subjectCode: 1 }, { unique: true, name: 'idx_subject_institute_code_unique' });
subjectSchema.index({ instituteId: 1, status: 1, name: 1 }, { name: 'idx_subject_institute_list' });
subjectSchema.index({ instituteId: 1, name: 'text', description: 'text' }, { name: 'idx_subject_institute_text' });

subjectSchema.plugin(tenantScope);

const Subject = mongoose.model('Subject', subjectSchema);

module.exports = Subject;
module.exports.SUBJECT_STATUS = SUBJECT_STATUS;
module.exports.SUBJECT_CODE_REGEX = SUBJECT_CODE_REGEX;
