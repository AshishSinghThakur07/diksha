// server/scripts/migrate-parents.js
// Module 10 — bring the database up to the parent/guardian schema.
//
// Parent and guardian-relationship records are a NEW domain: there is nothing to convert, so this migration only
// makes the collections and their indexes exist exactly as the schemas declare them. The indexes matter for
// correctness, not just speed:
//   parents            list/search indexes only — no unique index (dedupe is advisory, see DATA_MODEL.md)
//   student_guardians  unique partial (instituteId, studentId, parentId) among ACTIVE rows — no duplicate active link
//                      unique partial (instituteId, studentId, isPrimary) among ACTIVE primary rows — one primary guardian
//   parent_events      list indexes only (append-only, no uniqueness needed)
//
//   node server/scripts/migrate-parents.js [--dry-run]
//
//   • idempotent: a second run changes nothing;
//   • --dry-run reports what WOULD be created / dropped and writes nothing;
//   • it never creates, edits or deletes a parent record or a relationship.
//
// NEVER point this at a database you have not backed up.

const path = require('path');
const mongoose = require('mongoose');
const Parent = require('../src/models/Parent');
const StudentGuardian = require('../src/models/StudentGuardian');
const ParentEvent = require('../src/models/ParentEvent');

const MODELS = [Parent, StudentGuardian, ParentEvent];

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{ dryRun: boolean, collections: Record<string, { toCreate: string[], toDrop: string[], indexes: string[] }>, indexesSynced: boolean }>}
 */
const migrateParents = async ({ dryRun = false } = {}) => {
  const report = { dryRun, collections: {}, indexesSynced: false };

  for (const model of MODELS) {
    const name = model.collection.collectionName;
    const diff = await model.diffIndexes();
    const declared = new Map(model.schema.indexes().map(([fields, options]) => [JSON.stringify(fields), options.name]));
    report.collections[name] = {
      toCreate: diff.toCreate.map((key) => declared.get(JSON.stringify(key)) || JSON.stringify(key)).sort(),
      toDrop: [...diff.toDrop].sort(),
      indexes: [],
    };
  }

  if (dryRun) return report;

  for (const model of MODELS) {
    await model.syncIndexes();
    const name = model.collection.collectionName;
    const indexes = await model.collection.indexes();
    report.collections[name].indexes = indexes.map((i) => i.name).sort();
  }
  report.indexesSynced = true;
  return report;
};

module.exports = { migrateParents, MODELS };

// ─── CLI ──────────────────────────────────────────────────────────────────────
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const dryRun = process.argv.includes('--dry-run');

  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
    const report = await migrateParents({ dryRun });
    console.log(`[migrate-parents]${dryRun ? ' (dry run — nothing written)' : ''}`, JSON.stringify(report, null, 2));
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[migrate-parents] failed:', err.message);
    process.exit(1);
  });
}
