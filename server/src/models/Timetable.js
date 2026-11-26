// server/src/models/Timetable.js
// Academic timetable entries for DIKSHA coaching institutes.
// Tenant-isolated via `tenantScope` and anchored to existing Branch, Batch, AcademicSession, Subject, and Tutor records.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');

const DAYS_OF_WEEK = Object.freeze([
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY',
  'SUNDAY',
]);

const TIMETABLE_STATUS = Object.freeze({
  ACTIVE:   'active',
  INACTIVE: 'inactive',
});

const ENTRY_TYPES = Object.freeze(['class', 'break', 'special']);
const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const toMinutes = (hhmm) => {
  const m = TIME_REGEX.exec(String(hhmm || '').trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
};

const timetableSchema = new mongoose.Schema(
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
      required: [true, 'Branch ID is required'],
      immutable: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch is required'],
    },
    subjectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Subject',
      default: null,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Tutor',
      default: null,
    },

    entryType: {
      type: String,
      enum: ENTRY_TYPES,
      default: 'class',
    },
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [150, 'Title cannot exceed 150 characters'],
    },
    room: {
      type: String,
      trim: true,
      default: '',
      maxlength: [80, 'Classroom/room cannot exceed 80 characters'],
    },

    dayOfWeek: {
      type: String,
      enum: DAYS_OF_WEEK,
      required: [true, 'Day of week is required'],
    },
    startTime: {
      type: String,
      required: [true, 'Start time is required'],
      trim: true,
      match: [TIME_REGEX, 'Start time must be in HH:MM (24-hour) format.'],
    },
    endTime: {
      type: String,
      required: [true, 'End time is required'],
      trim: true,
      match: [TIME_REGEX, 'End time must be in HH:MM (24-hour) format.'],
    },
    startMinutes: {
      type: Number,
      required: true,
      min: 0,
      max: 1439,
    },
    endMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 1440,
    },

    description: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    status: {
      type: String,
      enum: Object.values(TIMETABLE_STATUS),
      default: TIMETABLE_STATUS.ACTIVE,
    },

    ...auditFields,
  },
  {
    timestamps: true,
    collection: 'timetables',
  }
);

timetableSchema.pre('validate', function deriveTimeMinutes() {
  const start = toMinutes(this.startTime);
  const end = toMinutes(this.endTime);
  if (start !== null) this.startMinutes = start;
  if (end !== null) this.endMinutes = end;
  if (start !== null && end !== null && end <= start) {
    this.invalidate('endTime', 'End time must be after start time.');
  }
});

// Query-driven indexes
timetableSchema.index({ instituteId: 1, batchId: 1, dayOfWeek: 1, startMinutes: 1 }, { name: 'idx_timetable_batch_day' });
timetableSchema.index({ instituteId: 1, teacherId: 1, dayOfWeek: 1, startMinutes: 1 }, { name: 'idx_timetable_teacher_day' });
timetableSchema.index({ instituteId: 1, branchId: 1, dayOfWeek: 1, status: 1 }, { name: 'idx_timetable_branch_day_status' });

timetableSchema.plugin(tenantScope);

const Timetable = mongoose.model('Timetable', timetableSchema);

module.exports = Timetable;
module.exports.DAYS_OF_WEEK = DAYS_OF_WEEK;
module.exports.TIMETABLE_STATUS = TIMETABLE_STATUS;
module.exports.ENTRY_TYPES = ENTRY_TYPES;
module.exports.TIME_REGEX = TIME_REGEX;
module.exports.toMinutes = toMinutes;
