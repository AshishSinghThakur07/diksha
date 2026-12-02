const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');
const { logEvent } = require('./audit');
const { loadSubscriptionContext, hasEntitlement } = require('../../subscription/gating');
const ASSET_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/avif'];
const assetUrl = (id) => id ? `/api/public/branding-assets/${id}` : '';

async function readBranding(id, { defaults = false, editor = false } = {}) {
  const { rows: [row] } = await mongoose.connection.pool.query(`SELECT i.name, b.display_name, b.accent_color, b.logo_url,
      b.logo_file_id, b.favicon_file_id
    FROM institutes i LEFT JOIN institute_brand_profiles b ON b.institute_id = i.id WHERE i.id = $1`, [id]);
  if (!row) throw AppError.notFound('Institute not found.');
  const result = {
    displayName: (!defaults && row.display_name) || row.name, accentColor: (!defaults && row.accent_color) || '#3456bb',
    logoUrl: defaults ? '' : row.logo_url || '',
  };
  if (!defaults && row.logo_file_id) {
    result.logoUrl = assetUrl(row.logo_file_id);
    if (editor) result.logoFileId = row.logo_file_id;
  }
  if (!defaults && row.favicon_file_id) {
    result.faviconUrl = assetUrl(row.favicon_file_id);
    if (editor) result.faviconFileId = row.favicon_file_id;
  }
  return result;
}

async function writeBranding(id, actor, { displayName, accentColor, logoUrl, logoFileId, faviconFileId }, support = false) {
  if (logoUrl && !logoFileId) {
    let url;
    try { url = new URL(logoUrl); } catch { throw AppError.badRequest('Enter a valid HTTPS image URL.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || !/\.(png|jpe?g|webp|avif)$/i.test(url.pathname)) {
      throw AppError.badRequest('Use an HTTPS URL ending in PNG, JPEG, WebP or AVIF.');
    }
  }
  return mongoose.connection.runTransaction(async (client) => {
    const previous = await readBranding(id, { editor: true });
    if (!support && !hasEntitlement(await loadSubscriptionContext(id), 'white_label.enabled')) {
      throw AppError.forbidden('White-label branding requires an eligible plan.');
    }
    const selected = [...new Set([logoFileId, faviconFileId].filter(Boolean))];
    if (selected.length) {
      const { rows } = await client.query(`SELECT id FROM files WHERE institute_id = $1 AND id = ANY($2::text[])
        AND status = 'active' AND category = 'institute_branding' AND access_level = 'public_branding'
        AND mime_type = ANY($3::text[]) FOR SHARE`, [id, selected, ASSET_TYPES]);
      if (rows.length !== selected.length) throw AppError.badRequest('Choose active image assets from this institute.');
    }
    await client.query(`INSERT INTO institute_brand_profiles (institute_id, display_name, accent_color, logo_url, logo_file_id, favicon_file_id)
      VALUES ($1,$2,$3,$4,$5,$6)
      ON CONFLICT (institute_id) DO UPDATE SET display_name = EXCLUDED.display_name, accent_color = EXCLUDED.accent_color,
        logo_url = EXCLUDED.logo_url, logo_file_id = EXCLUDED.logo_file_id, favicon_file_id = EXCLUDED.favicon_file_id, updated_at = now()`,
    [id, displayName, accentColor, logoFileId ? '' : logoUrl, logoFileId || null, faviconFileId || null]);
    const updated = await readBranding(id, { editor: true });
    const fields = Object.keys({ ...previous, ...updated }).filter((key) => previous[key] !== updated[key]);
    if (fields.length) await logEvent(client, id, actor, 'branding.updated', { fields });
    return updated;
  });
}

async function resetBranding(id, actor) {
  return mongoose.connection.runTransaction(async (client) => {
    const defaults = await readBranding(id, { defaults: true });
    const deleted = await client.query('DELETE FROM institute_brand_profiles WHERE institute_id = $1', [id]);
    if (deleted.rowCount) await logEvent(client, id, actor, 'branding.updated', { reset: true });
    return defaults;
  });
}

async function readAsset(fileId, domain) {
  if (domain && !domain.ready) throw AppError.notFound('Branding image not found.');
  const { rows: [file] } = await mongoose.connection.pool.query(`SELECT f.mime_type, f.secure_url, f.binary_data
    FROM files f JOIN institute_brand_profiles b ON b.institute_id = f.institute_id AND f.id IN (b.logo_file_id, b.favicon_file_id)
    JOIN institutes i ON i.id = b.institute_id AND i.status = 'active'
    WHERE f.id = $1 AND f.status = 'active' AND f.category = 'institute_branding' AND f.access_level = 'public_branding'
    AND f.mime_type = ANY($2::text[]) AND ($3::text IS NULL OR i.id = $3)`, [fileId, ASSET_TYPES, domain?.instituteId || null]);
  if (!file || (!file.binary_data && !file.secure_url?.startsWith('https://'))) throw AppError.notFound('Branding image not found.');
  return file;
}

module.exports = { readBranding, writeBranding, resetBranding, readAsset };
