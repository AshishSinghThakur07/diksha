// server/scripts/migrate-branches.js
// Module 06 / Sprint 02 — idempotent "migration" for the branches collection.
//
// MongoDB has no DDL migrations, so this script brings legacy branch documents (written before
// Module 06) up to the current schema and (re)creates the indexes.
//
//   1. backfills `code` (unique per institute) from the slug where missing/invalid/duplicated
//   2. normalizes legacy `status` values (inactive / pending / unknown → suspended)
//   3. fills new fields (address.line2/country, description, contactPerson, settings overrides)
//   4. guarantees exactly one head office per institute
//   5. syncs indexes (drops obsolete ones, builds the new unique indexes)
//
// Safe to run repeatedly: a second run reports zero changes.
//
// Usage:  node server/scripts/migrate-branches.js [--dry-run]     (reads MONGODB_URI from server/.env)
// NEVER point this at a database you have not backed up.

const path = require('path');
const mongoose = require('mongoose');
const Branch = require('../src/models/Branch');
const { BRANCH_STATUS, BRANCH_CODE_REGEX } = require('../src/models/Branch');

const VALID_STATUSES = new Set(Object.values(BRANCH_STATUS));

const deriveCode = (slug, used) => {
  const base = String(slug || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'BRANCH';
  let candidate = base;
  for (let n = 2; used.has(candidate); n += 1) {
    candidate = `${base.slice(0, 10 - String(n).length)}${n}`;
  }
  return candidate;
};

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{scanned:number, updated:number, codesBackfilled:number, statusNormalized:number,
 *                    headOfficesFixed:number, defaultsFilled:number, indexesSynced:boolean}>}
 */
const migrateBranches = async ({ dryRun = false } = {}) => {
  const collection = mongoose.connection.collection('branches'); // raw: legacy docs may not pass validation
  const docs = await collection.find({}).sort({ instituteId: 1, createdAt: 1, _id: 1 }).toArray();

  const report = {
    scanned: docs.length,
    updated: 0,
    codesBackfilled: 0,
    statusNormalized: 0,
    headOfficesFixed: 0,
    defaultsFilled: 0,
    indexesSynced: false,
  };

  // Group by institute (docs are already ordered by institute, then age)
  const byInstitute = new Map();
  for (const doc of docs) {
    const key = String(doc.instituteId);
    if (!byInstitute.has(key)) byInstitute.set(key, []);
    byInstitute.get(key).push(doc);
  }

  const operations = [];

  for (const branches of byInstitute.values()) {
    // ── codes ────────────────────────────────────────────────────────────────
    const used = new Set();
    const needsCode = [];
    for (const b of branches) {
      const code = typeof b.code === 'string' ? b.code.trim().toUpperCase() : '';
      if (code && BRANCH_CODE_REGEX.test(code) && !used.has(code)) used.add(code);
      else needsCode.push(b);
    }
    const newCodes = new Map();
    for (const b of needsCode) {
      const code = deriveCode(b.slug, used);
      used.add(code);
      newCodes.set(String(b._id), code);
    }

    // ── head office ──────────────────────────────────────────────────────────
    const heads = branches.filter((b) => b.isHeadOffice === true);
    const keepHead = heads[0] || branches[0];

    for (const b of branches) {
      const set = {};

      if (newCodes.has(String(b._id))) {
        set.code = newCodes.get(String(b._id));
        report.codesBackfilled += 1;
      } else if (b.code !== String(b.code).trim().toUpperCase()) {
        set.code = String(b.code).trim().toUpperCase();
      }

      if (!VALID_STATUSES.has(b.status)) {
        set.status = BRANCH_STATUS.SUSPENDED;
        report.statusNormalized += 1;
      }

      const shouldBeHead = String(b._id) === String(keepHead._id);
      if ((b.isHeadOffice === true) !== shouldBeHead) {
        set.isHeadOffice = shouldBeHead;
        report.headOfficesFixed += 1;
      }

      let defaulted = false;
      const fill = (field, value) => {
        set[field] = value;
        defaulted = true;
      };
      const address = b.address || {};
      if (address.line2 === undefined)   fill('address.line2', '');
      if (address.country === undefined) fill('address.country', 'India');
      if (b.description === undefined)   fill('description', '');
      if (!b.contactPerson)              fill('contactPerson', { name: '', phone: '' });
      if (!b.settings) {
        fill('settings', { language: null, timezone: null, currency: null, dateFormat: null, timeFormat: null });
      }
      if (defaulted) report.defaultsFilled += 1;

      if (Object.keys(set).length > 0) {
        operations.push({ updateOne: { filter: { _id: b._id }, update: { $set: set } } });
        report.updated += 1;
      }
    }
  }

  if (!dryRun) {
    if (operations.length > 0) await collection.bulkWrite(operations, { ordered: true });
    // Drops indexes that are no longer in the schema and builds the missing ones.
    await Branch.syncIndexes();
    report.indexesSynced = true;
  }

  return report;
};

module.exports = { migrateBranches };

// ─── CLI ──────────────────────────────────────────────────────────────────────
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const dryRun = process.argv.includes('--dry-run');

  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI);
    const report = await migrateBranches({ dryRun });
    console.log(`[migrate-branches] ${dryRun ? 'DRY RUN — ' : ''}`, report);
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[migrate-branches] failed:', err.message);
    process.exit(1);
  });
}
