// server/src/models/AcademicSessionEvent.js
// Audit trail of academic sessions. Tenant-owned and APPEND-ONLY (same pattern as StudentEvent / SubscriptionEvent).
//
// Events are written ONLY by the academic session service, after the change they describe. There is no
// endpoint that creates one and the model refuses updates and deletes, so history cannot be rewritten
// through the application.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');
const { SESSION_STATUS } = require('./AcademicSession');

const EVENT_TYPES = Object.freeze([
  'SESSION_CREATED',
  'SESSION_UPDATED',
  'SESSION_STATUS_CHANGED',
  'SESSION_SET_CURRENT',
  'SESSION_ARCHIVED',
]);

const STATUS_VALUES = [...Object.values(SESSION_STATUS), null];

const academicSessionEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    sessionId:   { type: mongoose.Schema.Types.ObjectId, ref: 'AcademicSession', required: [true, 'Session is required'] },
    type:        { type: String, enum: EVENT_TYPES, required: [true, 'Event type is required'] },

    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'The acting user is required'] },
    actorRole: { type: String, required: [true, 'The acting role is required'] },

    fromStatus: { type: String, enum: STATUS_VALUES, default: null },
    toStatus:   { type: String, enum: STATUS_VALUES, default: null },
    fields: {
      type: [{ type: String, trim: true, maxlength: 40, match: /^[A-Za-z][A-Za-z0-9.]*$/ }],
      default: [],
      validate: { validator: (v) => v.length <= 20, message: 'Too many field names.' },
    },
    reason: { type: String, trim: true, default: '', maxlength: [200, 'Reason cannot exceed 200 characters'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'academic_session_events' }
);

academicSessionEventSchema.index({ instituteId: 1, sessionId: 1, createdAt: -1 }, { name: 'idx_session_event_session_time' });
academicSessionEventSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_session_event_institute_time' });

academicSessionEventSchema.plugin(tenantScope);
academicSessionEventSchema.plugin(appendOnly);

const AcademicSessionEvent = mongoose.model('AcademicSessionEvent', academicSessionEventSchema);

module.exports = AcademicSessionEvent;
module.exports.EVENT_TYPES = EVENT_TYPES;
