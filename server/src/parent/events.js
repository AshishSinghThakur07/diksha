// server/src/parent/events.js
// The ONLY way a parent/guardian audit event comes into existence. Called by the parent/guardian services AFTER
// the change they describe; nothing exposed over HTTP can create one.
//
// An event NEVER fails the request: the parent/relationship record is the source of truth and is already changed,
// so an error here would only make the client retry a change that happened. A failure is logged (event type +
// error name — never a record) so it is visible to operators.
//
// Privacy: an event carries ids, field NAMES, and the relationship type — never a value, name, contact or address.

const ParentEvent = require('../models/ParentEvent');
const { EVENT_TYPES } = require('../models/ParentEvent');

/**
 * @param {object} access  the actor's AccessContext
 * @param {{ parentId?: any, studentId?: any, relationshipId?: any }} subject
 * @param {{ type: string, relationshipType?: string|null, fields?: string[], reason?: string }} event
 * @returns {Promise<boolean>} whether the event was stored
 */
const recordParentEvent = async (access, subject, event) => {
  try {
    if (!EVENT_TYPES.includes(event.type)) throw new TypeError(`Unknown parent event type "${event.type}"`);
    await ParentEvent.create({
      instituteId: access.instituteId,
      type: event.type,
      parentId: subject.parentId || null,
      studentId: subject.studentId || null,
      relationshipId: subject.relationshipId || null,
      actorId: access.userId,
      actorRole: access.role,
      relationshipType: event.relationshipType || null,
      fields: event.fields || [],
      reason: event.reason || '',
    });
    return true;
  } catch (err) {
    console.error(`[parents] audit event ${event && event.type} was not recorded (${(err && err.name) || 'error'})`);
    return false;
  }
};

module.exports = { recordParentEvent, EVENT_TYPES };
