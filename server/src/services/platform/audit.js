const AppError = require('../../utils/AppError');

function logEvent(client, instituteId, actorId, type, detail) {
  return client.query('INSERT INTO platform_events (institute_id, actor_id, event_type, detail) VALUES ($1,$2,$3,$4)',
    [instituteId, actorId, type, detail]);
}

function setInstituteAuditContext(client, actor, reason) {
  return client.query("SELECT set_config('diksha.audit_actor', $1, true), set_config('diksha.audit_reason', $2, true)",
    [actor ? String(actor) : '', reason || '']);
}

async function listEvents(pool, { instituteId, type, before }) {
  if (before && BigInt(before) > 9223372036854775807n) throw AppError.badRequest('Invalid audit cursor.');
  const { rows } = await pool.query(`SELECT e.id, e.event_type, e.created_at, e.detail, i.id AS institute_id,
      i.name AS institute_name, u.full_name AS actor_name
    FROM platform_events e JOIN institutes i ON i.id = e.institute_id LEFT JOIN users u ON u.id = e.actor_id
    WHERE ($1::text IS NULL OR e.institute_id = $1) AND ($2::text IS NULL OR e.event_type = $2)
      AND ($3::bigint IS NULL OR e.id < $3) ORDER BY e.id DESC LIMIT 51`, [instituteId || null, type || null, before || null]);
  return { items: rows.slice(0, 50), nextCursor: rows.length > 50 ? rows[49].id : null };
}

module.exports = { logEvent, setInstituteAuditContext, listEvents };
