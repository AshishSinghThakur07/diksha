// server/src/models/AttendanceSession.js
// Multi-tenant Attendance Session model (Module 17).
// Each document represents one attendance session for a Batch on a specific calendar day (`dateKey`)
// optionally bound to a specific Timetable slot (`timetableEntryId`).

const mongoose = require('mongoose');
const Branch = require('./Branch');
const tenantScope = require('../utils/schema/tenantScope');
const { auditFields } = require('../utils/schema/baseSchema');
const {
  ATTENDANCE_RECORD_STATUS,
  RECORD_STATUS_VALUES,
  SESSION_STATUS,
  SESSION_STATUS_VALUES,
  isMarkedStatus,
  parseDateInfo,
} = require('../attendance/calculations');

const MAX_RECORDS_PER_SESSION = 500;

const attendanceRecordSchema = new mongoose.Schema(
  {
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Student',
      required: [true, 'Student ID is required'],
    },
    status: {
      type: String,
      enum: {
        values: RECORD_STATUS_VALUES,
        message: 'Attendance status must be present, absent, late, leave, or unmarked.',
      },
      default: ATTENDANCE_RECORD_STATUS.UNMARKED,
      required: true,
    },
    remarks: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Remarks cannot exceed 300 characters'],
    },
    markedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    markedAt:  { type: Date, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    updatedAt: { type: Date, default: null },
  },
  { _id: true }
);

const attendanceSessionSchema = new mongoose.Schema(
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
    batchId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Batch',
      required: [true, 'Batch is required'],
      immutable: true,
    },
    academicSessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AcademicSession',
      default: null,
    },
    timetableEntryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Timetable',
      default: null,
      immutable: true,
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

    attendanceDate: {
      type: Date,
      required: [true, 'Attendance date is required'],
    },
    dateKey: {
      type: String,
      required: [true, 'Date key is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date key must be YYYY-MM-DD'],
    },

    sessionStatus: {
      type: String,
      enum: SESSION_STATUS_VALUES,
      default: SESSION_STATUS.DRAFT,
    },
    lateCountsAsPresent: {
      type: Boolean,
      default: true,
    },
    isHoliday: {
      type: Boolean,
      default: false,
    },
    notes: {
      type: String,
      trim: true,
      default: '',
      maxlength: [500, 'Session notes cannot exceed 500 characters'],
    },

    records: {
      type: [attendanceRecordSchema],
      default: [],
      validate: {
        validator: (v) => v.length <= MAX_RECORDS_PER_SESSION,
        message: `An attendance session cannot hold more than ${MAX_RECORDS_PER_SESSION} records.`,
      },
    },

    markedBy:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    markedAt:    { type: Date, default: null },
    finalizedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    finalizedAt: { type: Date, default: null },

    archivedAt: { type: Date, default: null },
    deletedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

    createdBy: { ...auditFields.createdBy, immutable: true },
    updatedBy: auditFields.updatedBy,
  },
  {
    timestamps: true,
    collection: 'attendance_sessions',
  }
);

// Prevent duplicate active sessions for the same institute + batch + day + timetable slot
// (including daily sessions where timetableEntryId === null).
attendanceSessionSchema.index(
  { instituteId: 1, batchId: 1, dateKey: 1, timetableEntryId: 1 },
  {
    unique: true,
    partialFilterExpression: { archivedAt: null },
    name: 'idx_att_session_unique',
  }
);
attendanceSessionSchema.index(
  { instituteId: 1, branchId: 1, archivedAt: 1, attendanceDate: -1 },
  { name: 'idx_att_branch_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, batchId: 1, archivedAt: 1, attendanceDate: -1 },
  { name: 'idx_att_batch_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, teacherId: 1, archivedAt: 1, attendanceDate: -1 },
  { name: 'idx_att_teacher_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, 'records.studentId': 1, attendanceDate: -1 },
  { name: 'idx_att_student_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, academicSessionId: 1, archivedAt: 1, attendanceDate: -1 },
  { name: 'idx_att_acad_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, subjectId: 1, archivedAt: 1, attendanceDate: -1 },
  { name: 'idx_att_subject_date' }
);
attendanceSessionSchema.index(
  { instituteId: 1, archivedAt: 1, dateKey: -1, sessionStatus: 1 },
  { name: 'idx_att_datekey_status' }
);

attendanceSessionSchema.pre('validate', async function normalizeAndValidate() {
  if (this.isNew && this.instituteId && this.branchId) {
    const branchOk = await Branch.exists({ _id: this.branchId }).byTenant(this.instituteId);
    if (!branchOk) this.invalidate('branchId', 'Branch not found in this institute.');
  }

  if (this.attendanceDate) {
    const info = parseDateInfo(this.attendanceDate);
    if (!info) {
      this.invalidate('attendanceDate', 'Invalid attendance date.');
    } else {
      this.attendanceDate = info.attendanceDate;
      this.dateKey = info.dateKey;
    }
  } else if (this.dateKey) {
    const info = parseDateInfo(this.dateKey);
    if (!info) {
      this.invalidate('dateKey', 'Invalid date key.');
    } else {
      this.attendanceDate = info.attendanceDate;
      this.dateKey = info.dateKey;
    }
  }

  const seen = new Set();
  for (const r of this.records || []) {
    const sid = String(r.studentId);
    if (seen.has(sid)) {
      this.invalidate('records', 'Duplicate student entries are not allowed in the same attendance session.');
      break;
    }
    seen.add(sid);
  }

  if (this.sessionStatus !== SESSION_STATUS.FINALIZED && this.sessionStatus !== SESSION_STATUS.CANCELLED) {
    const hasAnyMarked = (this.records || []).some((r) => isMarkedStatus(r.status));
    this.sessionStatus = hasAnyMarked ? SESSION_STATUS.MARKED : SESSION_STATUS.DRAFT;
  }
});

attendanceSessionSchema.plugin(tenantScope);

const AttendanceSession = mongoose.model('AttendanceSession', attendanceSessionSchema);

module.exports = AttendanceSession;
module.exports.MAX_RECORDS_PER_SESSION = MAX_RECORDS_PER_SESSION;
