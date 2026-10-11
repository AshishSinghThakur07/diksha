// server/src/models/TutorEvent.js
// Audit trail of tutor records. Tenant-owned and APPEND-ONLY (same pattern as StudentEvent / SubscriptionEvent).
//
// Events are written ONLY by the tutor service, after the change they describe. There is no endpoint that creates one and the model refuses
// updates and deletes, so history cannot be rewritten through the application.
//
// PRIVACY: an event stores ids, the NAMES of the fields that changed and (for a status change) the two statuses — never a field's value, never a
// name, contact or note. There are no document events because documents are not implemented (DOCUMENTS.md).

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');
const { TUTOR_STATUS } = require('./Tutor');

const EVENT_TYPES = Object.freeze([
  'TUTOR_CREATED',
  'TUTOR_UPDATED',
  'TUTOR_STATUS_CHANGED',
  'TUTOR_ARCHIVED',
  'TUTOR_BRANCH_ASSIGNED',
  'TUTOR_BRANCH_REMOVED',
  'TUTOR_ACCOUNT_LINKED',
  'TUTOR_ACCOUNT_UNLINKED',
]);

const STATUS_VALUES = [...Object.values(TUTOR_STATUS), null];

const tutorEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    tutorId:     { type: mongoose.Schema.Types.ObjectId, ref: 'Tutor', required: [true, 'Tutor is required'] },
    // Only set for TUTOR_BRANCH_ASSIGNED / TUTOR_BRANCH_REMOVED.
    branchId:    { type: mongoose.Schema.Types.ObjectId, ref: 'Branch', default: null },
    type:        { type: String, enum: EVENT_TYPES, required: [true, 'Event type is required'] },

    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'The acting user is required'] },
    actorRole: { type: String, required: [true, 'The acting role is required'] },

    fromStatus: { type: String, enum: STATUS_VALUES, default: null },
    toStatus:   { type: String, enum: STATUS_VALUES, default: null },
    // TUTOR_UPDATED: which fields changed (names only)
    fields: {
      type: [{ type: String, trim: true, maxlength: 40, match: /^[A-Za-z][A-Za-z0-9.]*$/ }],
      default: [],
      validate: { validator: (v) => v.length <= 20, message: 'Too many field names.' },
    },
    reason: { type: String, trim: true, default: '', maxlength: [200, 'Reason cannot exceed 200 characters'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'tutor_events' }
);

tutorEventSchema.index({ instituteId: 1, tutorId: 1, createdAt: -1 }, { name: 'idx_tutor_event_tutor_time' });
tutorEventSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_tutor_event_institute_time' });

tutorEventSchema.plugin(tenantScope);
tutorEventSchema.plugin(appendOnly);

const TutorEvent = mongoose.model('TutorEvent', tutorEventSchema);

module.exports = TutorEvent;
module.exports.EVENT_TYPES = EVENT_TYPES;
