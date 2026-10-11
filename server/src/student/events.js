// server/src/student/events.js
// The ONLY way a student audit event comes into existence. Called by the student service AFTER the change it describes; nothing exposed over HTTP can
// create one.
//
// An event NEVER fails the request: the student record is the source of truth and is already changed, so an error here would only make the client
// retry a change that happened. A failure is logged (event type + error name — never a record) so it is visible to operators. The lifecycle
// facts that matter most (who admitted, who ended an enrollment and why) are stored INSIDE the student document and are atomic with the change.
//
// Privacy: an event carries ids, field NAMES and statuses — never a value, never a name, contact or address.

const StudentEvent = require('../models/StudentEvent');
const { EVENT_TYPES } = require('../models/StudentEvent');

/**
 * @param {object} access   the actor's AccessContext
 * @param {{ _id: any, branchId: any }} student
 * @param {{ type: string, fromStatus?: string|null, toStatus?: string|null, fields?: string[], reason?: string }} event
 * @returns {Promise<boolean>} whether the event was stored
 */
const recordStudentEvent = async (access, student, event) => {
  try {
    if (!EVENT_TYPES.includes(event.type)) throw new TypeError(`Unknown student event type "${event.type}"`);
    await StudentEvent.create({
      instituteId: access.instituteId,
      branchId: student.branchId,
      studentId: student._id,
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
    console.error(`[students] audit event ${event && event.type} was not recorded (${(err && err.name) || 'error'})`);
    return false;
  }
};

module.exports = { recordStudentEvent, EVENT_TYPES };
