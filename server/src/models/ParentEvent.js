// server/src/models/ParentEvent.js
// Audit trail of parent records and parent–student relationships. Tenant-owned and APPEND-ONLY (same pattern as
// StudentEvent / SubscriptionEvent).
//
// Events are written ONLY by the parent/guardian services, after the change they describe. There is no endpoint
// that creates one and the model refuses updates and deletes, so history cannot be rewritten through the application.
//
// PRIVACY: an event stores ids, the NAMES of fields that changed, and the relationship type where relevant —
// never a field's value, never a name, contact, or address.

const mongoose = require('mongoose');
const tenantScope = require('../utils/schema/tenantScope');
const appendOnly = require('../utils/schema/appendOnly');
const { RELATIONSHIP_TYPES } = require('./StudentGuardian');

const EVENT_TYPES = Object.freeze([
  'PARENT_CREATED',
  'PARENT_UPDATED',
  'PARENT_ARCHIVED',
  'PARENT_ACCOUNT_LINKED',
  'PARENT_ACCOUNT_UNLINKED',
  'GUARDIAN_LINKED',
  'GUARDIAN_RELATIONSHIP_UPDATED',
  'GUARDIAN_UNLINKED',
  'PRIMARY_GUARDIAN_CHANGED',
]);

const parentEventSchema = new mongoose.Schema(
  {
    instituteId: { type: mongoose.Schema.Types.ObjectId, ref: 'Institute', required: [true, 'Institute is required'], immutable: true },
    type:        { type: String, enum: EVENT_TYPES, required: [true, 'Event type is required'] },

    // Subject — whichever applies to the event type. A PARENT_* event fills parentId only; a GUARDIAN_*/PRIMARY_*
    // event fills all three (the relationship and both sides it connects).
    parentId:  { type: mongoose.Schema.Types.ObjectId, ref: 'Parent', default: null },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', default: null },
    relationshipId: { type: mongoose.Schema.Types.ObjectId, ref: 'StudentGuardian', default: null },

    actorId:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: [true, 'The acting user is required'] },
    actorRole: { type: String, required: [true, 'The acting role is required'] },

    relationshipType: { type: String, enum: [...RELATIONSHIP_TYPES, null], default: null },
    // PARENT_UPDATED / GUARDIAN_RELATIONSHIP_UPDATED: which fields changed (names only)
    fields: {
      type: [{ type: String, trim: true, maxlength: 40, match: /^[A-Za-z][A-Za-z0-9.]*$/ }],
      default: [],
      validate: { validator: (v) => v.length <= 20, message: 'Too many field names.' },
    },
    reason: { type: String, trim: true, default: '', maxlength: [200, 'Reason cannot exceed 200 characters'] },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'parent_events' }
);

parentEventSchema.index({ instituteId: 1, parentId: 1, createdAt: -1 }, { name: 'idx_parent_event_parent_time' });
parentEventSchema.index({ instituteId: 1, studentId: 1, createdAt: -1 }, { name: 'idx_parent_event_student_time' });
parentEventSchema.index({ instituteId: 1, createdAt: -1 }, { name: 'idx_parent_event_institute_time' });

parentEventSchema.plugin(tenantScope);
parentEventSchema.plugin(appendOnly);

const ParentEvent = mongoose.model('ParentEvent', parentEventSchema);

module.exports = ParentEvent;
module.exports.EVENT_TYPES = EVENT_TYPES;
