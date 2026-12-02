const mongoose = require('mongoose');
const AppError = require('../../utils/AppError');
const { logEvent } = require('./audit');

async function readBranding(id) {
  const { rows: [row] } = await mongoose.connection.pool.query(`SELECT i.name, b.display_name, b.accent_color, b.logo_url
    FROM institutes i LEFT JOIN institute_brand_profiles b ON b.institute_id = i.id WHERE i.id = $1`, [id]);
  if (!row) throw AppError.notFound('Institute not found.');
  return { displayName: row.display_name || row.name, accentColor: row.accent_color || '#3456bb', logoUrl: row.logo_url || '' };
}

function writeBranding(id, actor, { displayName, accentColor, logoUrl }) {
  if (logoUrl) {
    let url;
    try { url = new URL(logoUrl); } catch { throw AppError.badRequest('Enter a valid HTTPS image URL.'); }
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || !/\.(png|jpe?g|webp|avif)$/i.test(url.pathname)) {
      throw AppError.badRequest('Use an HTTPS URL ending in PNG, JPEG, WebP or AVIF.');
    }
  }
  return mongoose.connection.runTransaction(async (client) => {
    await readBranding(id);
    await client.query(`INSERT INTO institute_brand_profiles (institute_id, display_name, accent_color, logo_url) VALUES ($1,$2,$3,$4)
      ON CONFLICT (institute_id) DO UPDATE SET display_name = EXCLUDED.display_name, accent_color = EXCLUDED.accent_color,
        logo_url = EXCLUDED.logo_url, updated_at = now()`, [id, displayName, accentColor, logoUrl]);
    await logEvent(client, id, actor, 'branding.updated', { fields: ['displayName', 'accentColor', 'logoUrl'] });
    return readBranding(id);
  });
}

module.exports = { readBranding, writeBranding };
