// server/src/models/CourseSubject.js
// The many-to-many link between a Course and a Subject, owned by the same institute as both.
//
//   Course 1 ─── * CourseSubject * ─── 1 Subject
//
// Carries the per-course ORDER of its subjects (for a syllabus display) and optional free-form metadata
// (e.g. weekly hours, weightage) — never a schedule, tutor or batch: those are later modules' concerns.
//
// Safe archival: a link that has history (it has ever been read as part of a course's syllabus by someone
// other than its creator — in practice, any link at all once created) is NEVER hard-deleted. "Removing" a
// subject from a course sets status=archived; the unique relationship index only applies to ACTIVE links,
// so the same course+subject pair can be re-added later as a fresh active link without colliding with its
// own archived history.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const COURSE_SUBJECT_STATUS = Object.freeze({
  ACTIVE:   'active',
  ARCHIVED: 'archived',
});

const MAX_ORDER = 100000;

const courseSubjectSchema = new mongoose.Schema(
  {
    instituteId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Institute',
      required: [true, 'Institute ID is required'],
      immutable: true,
    },
    courseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Course',
      required: [true, 'Course is required'],
      immutable: true,
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      required: [true, 'Subject is required'],
      immutable: true,
    },

    // Position of this subject within the course's syllabus (1-based, unique per active link within a course).
    order: {
      type: Number,
      required: [true, 'Order is required'],
      min: [1, 'Order must be at least 1'],
      max: [MAX_ORDER, `Order cannot exceed ${MAX_ORDER}`],
      validate: { validator: Number.isInteger, message: 'Order must be a whole number.' },
    },
    // Optional free-form notes (e.g. weekly hours, weightage) — never a schedule, tutor or batch reference.
    metadata: {
      weeklyHours: { type: Number, min: 0, max: 200, default: null },
      weightage:   { type: Number, min: 0, max: 100, default: null },
      notes:       { type: String, trim: true, default: '', maxlength: 500 },
    },

    status: { type: String, enum: Object.values(COURSE_SUBJECT_STATUS), default: COURSE_SUBJECT_STATUS.ACTIVE },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'course_subjects',
  }
);

// Duplicate-relationship prevention: at most one ACTIVE link per (course, subject) pair in an institute.
// Archived links are exempt so a re-add after removal does not collide with history.
courseSubjectSchema.index(
  { instituteId: 1, courseId: 1, subjectId: 1 },
  { unique: true, partialFilterExpression: { status: COURSE_SUBJECT_STATUS.ACTIVE }, name: 'idx_coursesubject_active_unique' }
);
// Ordering within a course must be unique among active links (no two subjects share a position).
courseSubjectSchema.index(
  { instituteId: 1, courseId: 1, order: 1 },
  { unique: true, partialFilterExpression: { status: COURSE_SUBJECT_STATUS.ACTIVE }, name: 'idx_coursesubject_active_order_unique' }
);
// The syllabus read: all active links of a course, in order.
courseSubjectSchema.index({ instituteId: 1, courseId: 1, status: 1, order: 1 }, { name: 'idx_coursesubject_course_list' });
// "Which courses use this subject" read.
courseSubjectSchema.index({ instituteId: 1, subjectId: 1, status: 1 }, { name: 'idx_coursesubject_subject_list' });

courseSubjectSchema.plugin(tenantScope);

const CourseSubject = mongoose.model('CourseSubject', courseSubjectSchema);

module.exports = CourseSubject;
module.exports.COURSE_SUBJECT_STATUS = COURSE_SUBJECT_STATUS;
module.exports.MAX_ORDER = MAX_ORDER;
