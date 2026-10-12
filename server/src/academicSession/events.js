// server/src/academicSession/events.js
// The ONLY way an academic-session audit event comes into existence. Called by the service AFTER the change
// it describes; nothing exposed over HTTP can create one.
//
// An event NEVER fails the request: the session record is already changed, so an error here would only make
// the client retry a change that happened. A failure is logged (event type + error name — never a record) so
// it is visible to operators.

const AcademicSessionEvent = require('../models/AcademicSessionEvent');
const { EVENT_TYPES } = require('../models/AcademicSessionEvent');

/**
 * @param {object} access   the actor's AccessContext
 * @param {{ _id: any }} session
 * @param {{ type: string, fromStatus?: string|null, toStatus?: string|null, fields?: string[], reason?: string }} event
 * @returns {Promise<boolean>} whether the event was stored
 */
const recordSessionEvent = async (access, session, event) => {
  try {
    if (!EVENT_TYPES.includes(event.type)) throw new TypeError(`Unknown academic session event type "${event.type}"`);
    await AcademicSessionEvent.create({
      instituteId: access.instituteId,
      sessionId: session._id,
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
    console.error(`[academic-sessions] audit event ${event && event.type} was not recorded (${(err && err.name) || 'error'})`);
    return false;
  }
};

module.exports = { recordSessionEvent, EVENT_TYPES };
