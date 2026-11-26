// server/src/models/AttendanceEvent.js
// Append-only audit trail for Attendance Management (Module 17).
// Every session creation, bulk mark, single record correction, finalization, and deletion logs an event
// so attendance history is never silently overwritten.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');

const ATTENDANCE_EVENT_TYPES = Object.freeze([
  'SESSION_CREATED',
  'BULK_MARKED',
  'RECORD_UPDATED',
  'SESSION_UPDATED',
  'SESSION_FINALIZED',
  'SESSION_DELETED',
]);

const attendanceEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: true, immutable: true },
    branchId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: true, immutable: true },
    sessionId:   { type: mongoose.Schema.Types.ObjectId, ref: 'AttendanceSession', required: true, immutable: true },
    batchId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Batch', required: true, immutable: true },
    dateKey:     { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    type:        { type: String, enum: ATTENDANCE_EVENT_TYPES, required: true },

    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: { type: String, required: true },

    changedStudentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }],
      default: [],
      validate: { validator: (v) => v.length <= 500, message: 'Too many student IDs in event.' },
    },
    changedCount: { type: Number, default: 0, min: 0 },
    fromStatus:   { type: String, default: null, maxlength: 40 },
    toStatus:     { type: String, default: null, maxlength: 40 },
    reason:       { type: String, trim: true, default: '', maxlength: 250 },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    collection: 'attendance_events',
  }
);

attendanceEventSchema.index({ instituteId: 1, sessionId: 1, createdAt: -1 }, { name: 'idx_att_event_session_time' });
attendanceEventSchema.index({ instituteId: 1, batchId: 1, createdAt: -1 }, { name: 'idx_att_event_batch_time' });

attendanceEventSchema.plugin(tenantScope);
attendanceEventSchema.plugin(appendOnly);

const AttendanceEvent = mongoose.model('AttendanceEvent', attendanceEventSchema);

module.exports = AttendanceEvent;
module.exports.ATTENDANCE_EVENT_TYPES = ATTENDANCE_EVENT_TYPES;
