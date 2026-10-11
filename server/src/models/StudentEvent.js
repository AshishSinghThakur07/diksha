// server/src/models/StudentEvent.js
// Audit trail of student records. Tenant-owned and APPEND-ONLY (same pattern as SubscriptionEvent).
//
// Events are written ONLY by the student service, after the change they describe. There is no endpoint that creates one and the model refuses
// updates and deletes, so history cannot be rewritten through the application.
//
// PRIVACY: an event stores ids, the NAMES of the fields that changed and (for a status change) the two statuses — never a field's value, never a name,
// contact or address. There are no document events because documents are not implemented.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');
const { STUDENT_STATUS } = require('./Student');

const EVENT_TYPES = Object.freeze([
  'STUDENT_CREATED',
  'STUDENT_UPDATED',
  'STUDENT_STATUS_CHANGED',
  'STUDENT_ARCHIVED',
]);

const STATUS_VALUES = [...Object.values(STUDENT_STATUS), null];

const studentEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    branchId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', required: [true, 'Branch is required'] },
    studentId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: [true, 'Student is required'] },
    type:        { type: String, enum: EVENT_TYPES, required: [true, 'Event type is required'] },

    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'The acting user is required'] },
    actorRole: { type: String, required: [true, 'The acting role is required'] },

    fromStatus: { type: String, enum: STATUS_VALUES, default: null },
    toStatus:   { type: String, enum: STATUS_VALUES, default: null },
    // STUDENT_UPDATED: which fields changed (names only)
    fields: {
      type: [{ type: String, trim: true, maxlength: 40, match: /^[A-Za-z][A-Za-z0-9.]*$/ }],
      default: [],
      validate: { validator: (v) => v.length <= 20, message: 'Too many field names.' },
    },
    reason: { type: String, trim: true, default: '', maxlength: [200, 'Reason cannot exceed 200 characters'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'student_events' }
);

studentEventSchema.index({ instituteId: 1, studentId: 1, createdAt: -1 }, { name: 'idx_student_event_student_time' });
studentEventSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_student_event_institute_time' });

studentEventSchema.plugin(tenantScope);
studentEventSchema.plugin(appendOnly);

const StudentEvent = mongoose.model('StudentEvent', studentEventSchema);

module.exports = StudentEvent;
module.exports.EVENT_TYPES = EVENT_TYPES;
