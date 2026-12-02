const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');
const { logEvent, setInstituteAuditContext } = require('./audit');
const { loadSubscriptionContext } = require('../../subscription/gating');
const { getUsageSnapshot } = require('../../subscription/usage');
const { parseEntitlementInput } = require('../../subscription/entitlements');
const { catalogEntry } = require('../../subscription/catalog');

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
      EXISTS (SELECT 1 FROM users u WHERE u.institute_id = i.id AND u.role = 'owner' AND u.status = 'active') AS has_owner,
      i.sessions_revoked_at,
      EXISTS (SELECT 1 FROM users u WHERE u.institute_id = i.id AND u.role = 'super_admin') AS platform_home
      FROM institutes i WHERE i.id = $1`, [id]);
  if (!row) throw AppError.notFound('Institute not found.');
  return { ...row, allowedStatuses: row.platform_home ? [] : transitions[row.status] };
}

async function instituteUsage(id) {
  const institute = await instituteDetail(id);
  const subscription = await loadSubscriptionContext(id);
  const usage = await getUsageSnapshot(id);
  const { rows: overrides } = await mongoose.connection.pool.query(
    'SELECT key, value FROM institute_entitlement_overrides WHERE institute_id = $1 ORDER BY key', [id]);
  const limits = Object.entries(usage).map(([key, used]) => ({
    key, used, limit: subscription.entitlements[key].limit, label: catalogEntry(key).label, unit: catalogEntry(key).unit,
  }));
  return { hasOwner: institute.has_owner, subscriptionStatus: subscription.state.effectiveStatus, entitled: subscription.active, limits, overrides };
}

function changeStatus(id, { status, expectedStatus, reason }, actor) {
  return mongoose.connection.transactionForCollection('institutes', async (client) => {
    const current = await instituteDetail(id);
    if (expectedStatus !== current.status) throw AppError.conflict('The institute status changed. Refresh and try again.');
    if (!current.allowedStatuses.includes(status)) throw AppError.conflict('That lifecycle transition is unavailable.');
    if (status === 'active') {
      const usage = await instituteUsage(id);
      if (!usage.hasOwner || !usage.entitled) throw AppError.conflict('Activation requires an active owner and an eligible subscription.');
      const aboveLimit = usage.limits.filter(({ used, limit }) => used !== null && limit !== null && used > limit);
      if (aboveLimit.length) throw AppError.conflict(`Usage exceeds the plan limits for ${aboveLimit.map(({ label }) => label.toLowerCase()).join(', ')}.`);
    }
    await setInstituteAuditContext(client, actor, reason);
    await client.query('UPDATE institutes SET status = $2, updated_by = $3, updated_at = now() WHERE id = $1', [id, status, actor]);
    return instituteDetail(id);
  });
}

function revokeSessions(id, actor, reason) {
  return mongoose.connection.transactionForCollection('institutes', async (client) => {
    const institute = await instituteDetail(id);
    if (institute.platform_home) throw AppError.conflict('Platform accounts are managed separately.');
    const { rows: [updated] } = await client.query(
      'UPDATE institutes SET sessions_revoked_at = clock_timestamp() WHERE id = $1 RETURNING sessions_revoked_at', [id]);
    await logEvent(client, id, actor, 'institute.sessions_revoked', { reason });
    return { revokedAt: updated.sessions_revoked_at };
  });
}

function updateOverride(id, key, { value, inherit, reason }, actor) {
  if (!catalogEntry(key)) throw AppError.badRequest('Unknown entitlement.');
  if (!inherit) parseEntitlementInput({ [key]: value });
  return mongoose.connection.transactionForCollection('institutes', async (client) => {
    const institute = await instituteDetail(id);
    if (institute.platform_home) throw AppError.conflict('Platform entitlements are managed separately.');
    const { rows: [previous] } = await client.query(
      'SELECT value FROM institute_entitlement_overrides WHERE institute_id = $1 AND key = $2', [id, key]);
    if (inherit) {
      await client.query('DELETE FROM institute_entitlement_overrides WHERE institute_id = $1 AND key = $2', [id, key]);
    } else {
      await client.query(`INSERT INTO institute_entitlement_overrides (institute_id, key, value) VALUES ($1, $2, $3)
        ON CONFLICT (institute_id, key) DO UPDATE SET value = EXCLUDED.value`, [id, key, JSON.stringify(value)]);
    }
    if (inherit ? previous : previous?.value !== value) {
      await logEvent(client, id, actor, 'institute.entitlement_updated', {
        key, previous: previous ? previous.value : 'plan', value: inherit ? 'plan' : value, reason,
      });
    }
    return instituteUsage(id);
  });
}

module.exports = { listInstitutes, instituteDetail, instituteUsage, changeStatus, revokeSessions, updateOverride };
