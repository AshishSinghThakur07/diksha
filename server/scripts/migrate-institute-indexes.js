// server/scripts/migrate-institute-indexes.js
// Replaces the legacy auto-named `slug_1` index on the institutes collection with the schema's
// `idx_institute_slug_unique`, then syncs the remaining Institute indexes.
//
// Why: the Institute schema used to declare the slug index twice (field-level `unique: true`, which
// builds `slug_1`, plus a named schema-level index on the same key). MongoDB refuses a second index on
// the same key under a different name (IndexOptionsConflict, code 85), so on a collection that already
// has `slug_1` Mongoose's index build fails every time it runs (every start with autoIndex on, i.e.
// non-production). The app keeps working — `slug_1` still enforces unique slugs — but the named index
// is never built. This script converges the collection. Fresh databases do not need it.
//
//   1. refuses to touch anything if duplicate slugs exist (the unique index could not be rebuilt)
//   2. drops `slug_1` if present
//   3. Institute.syncIndexes() — builds `idx_institute_slug_unique` and the other declared indexes
//
// Between steps 2 and 3 (milliseconds on a normal institutes collection) slug uniqueness is not
// enforced, so run it while institute sign-ups are quiet. Safe to run repeatedly: a second run is a no-op.
//
// Usage:  node server/scripts/migrate-institute-indexes.js [--dry-run]     (reads MONGODB_URI from server/.env)
// NEVER point this at a database you have not backed up.

const path = require('path');
const mongoose = require('mongoose');
const Institute = require('../src/models/Institute');

const LEGACY_INDEX = 'slug_1';

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{legacyIndexFound:boolean, legacyIndexDropped:boolean, duplicateSlugs:Array<{slug:*, count:number}>,
 *                    indexesSynced:boolean}>}
 */
const migrateInstituteIndexes = async ({ dryRun = false } = {}) => {
  const collection = Institute.collection;
  const report = { legacyIndexFound: false, legacyIndexDropped: false, duplicateSlugs: [], indexesSynced: false };

  const existing = await collection.indexes().catch((err) => {
    if (err.codeName === 'NamespaceNotFound') return []; // collection not created yet
    throw err;
  });
  report.legacyIndexFound = existing.some((i) => i.name === LEGACY_INDEX && JSON.stringify(i.key) === '{"slug":1}');

  const duplicates = await collection
    .aggregate([{ $group: { _id: '$slug', count: { $sum: 1 } } }, { $match: { count: { $gt: 1 } } }, { $limit: 20 }])
    .toArray();
  report.duplicateSlugs = duplicates.map((d) => ({ slug: d._id, count: d.count }));

  if (dryRun) return report;

  if (report.duplicateSlugs.length > 0) {
    // Dropping slug_1 now could leave the collection with no unique slug index at all.
    const sample = report.duplicateSlugs.map((d) => `${JSON.stringify(d.slug)} ×${d.count}`).join(', ');
    throw new Error(`Duplicate institute slugs found (${sample}). Resolve them first; nothing was changed.`);
  }

  if (report.legacyIndexFound) {
    await collection.dropIndex(LEGACY_INDEX);
    report.legacyIndexDropped = true;
  }
  await Institute.syncIndexes();
  report.indexesSynced = true;

  return report;
};

module.exports = { migrateInstituteIndexes, LEGACY_INDEX };

// ─── CLI ──────────────────────────────────────────────────────────────────────
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const dryRun = process.argv.includes('--dry-run');

  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    // autoIndex off: this script owns the Institute indexes, Mongoose must not race it on connect.
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
    const report = await migrateInstituteIndexes({ dryRun });
    console.log(`[migrate-institute-indexes] ${dryRun ? 'DRY RUN — ' : ''}`, report);
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[migrate-institute-indexes] failed:', err.message);
    process.exit(1);
  });
}
