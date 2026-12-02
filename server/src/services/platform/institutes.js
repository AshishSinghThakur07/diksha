const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');
const { setInstituteAuditContext } = require('./audit');

const transitions = {
  active: ['suspended', 'archived'], suspended: ['active', 'archived'], pending: ['active', 'archived'],
  inactive: ['active', 'archived'], archived: [],
};

async function listInstitutes({ search, status, page = 1 }) {
  const { rows } = await mongoose.connection.pool.query(`SELECT i.id, i.name, i.slug, i.status, i.created_at,
      d.hostname, p.name AS plan_name
    FROM institutes i LEFT JOIN institute_domains d ON d.institute_id = i.id
    LEFT JOIN subscriptions s ON s.institute_id = i.id AND s.status IN ('trialing','active','past_due','paused')
    LEFT JOIN plans p ON p.id = s.plan_id
    WHERE ($1::text IS NULL OR position(lower($1) in lower(i.name)) > 0 OR position(lower($1) in i.slug) > 0)
      AND ($2::text IS NULL OR i.status = $2) ORDER BY i.created_at DESC, i.id DESC LIMIT 26 OFFSET $3`,
  [search || null, status || null, (page - 1) * 25]);
  return { items: rows.slice(0, 25), hasMore: rows.length > 25 };
}

async function instituteDetail(id) {
  const { rows: [row] } = await mongoose.connection.pool.query(`SELECT i.id, i.name, i.slug, i.status, i.created_at,
      (SELECT count(*)::int FROM branches b WHERE b.institute_id = i.id AND b.status = 'active') AS active_branches,
      (SELECT count(*)::int FROM users u WHERE u.institute_id = i.id AND u.status = 'active') AS active_users,
      EXISTS (SELECT 1 FROM users u WHERE u.institute_id = i.id AND u.role = 'super_admin') AS platform_home
      FROM institutes i WHERE i.id = $1`, [id]);
  if (!row) throw AppError.notFound('Institute not found.');
  return { ...row, allowedStatuses: row.platform_home ? [] : transitions[row.status] };
}

function changeStatus(id, { status, expectedStatus, reason }, actor) {
  return mongoose.connection.transactionForCollection('institutes', async (client) => {
    const current = await instituteDetail(id);
    if (expectedStatus !== current.status) throw AppError.conflict('The institute status changed. Refresh and try again.');
    if (!current.allowedStatuses.includes(status)) throw AppError.conflict('That lifecycle transition is unavailable.');
    await setInstituteAuditContext(client, actor, reason);
    await client.query('UPDATE institutes SET status = $2, updated_by = $3, updated_at = now() WHERE id = $1', [id, status, actor]);
    return instituteDetail(id);
  });
}

module.exports = { listInstitutes, instituteDetail, changeStatus };
