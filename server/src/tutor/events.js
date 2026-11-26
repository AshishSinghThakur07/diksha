// server/src/tutor/events.js
// The ONLY way a tutor audit event comes into existence. Called by the tutor service AFTER the change it describes; nothing exposed over HTTP
// can create one.
//
// An event NEVER fails the request: the tutor record is the source of truth and is already changed, so an error here would only make the
// client retry a change that happened. A failure is logged (event type + error name — never a record) so it is visible to operators.
//
// Privacy: an event carries ids, field NAMES and statuses — never a value, never a name, contact or note.

const TutorEvent = require('../models/TutorEvent');
const { EVENT_TYPES } = require('../models/TutorEvent');

/**
 * @param {object} access   the actor's AccessContext
 * @param {{ _id: any }} tutor
 * @param {{ type: string, branchId?: any, fromStatus?: string|null, toStatus?: string|null, fields?: string[], reason?: string }} event
 * @returns {Promise<boolean>} whether the event was stored
 */
const recordTutorEvent = async (access, tutor, event) => {
  try {
    if (!EVENT_TYPES.includes(event.type)) throw new TypeError(`Unknown tutor event type "${event.type}"`);
    await TutorEvent.create({
      instituteId: access.instituteId,
      tutorId: tutor._id,
      branchId: event.branchId || null,
      type: event.type,
      actorId: access.userId,
      actorRole: access.role,
      fromStatus: event.fromStatus || null,
      toStatus: event.toStatus || null,
      fields: event.fields || [],
      reason: event.reason || '',
    });
    return true;
  } catch (err) {
    console.error(`[tutors] audit event ${event && event.type} was not recorded (${(err && err.name) || 'error'})`);
    return false;
  }
};

module.exports = { recordTutorEvent, EVENT_TYPES };
