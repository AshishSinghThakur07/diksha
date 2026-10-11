// server/scripts/migrate-students.js
// Module 09 — bring the database up to the student schema.
//
// Student records are a NEW domain: there is nothing to convert, so this migration only makes the collections and their indexes exist exactly as
// the schemas declare them. The indexes matter for correctness, not just speed:
//   students      unique (instituteId, admissionNumber)  — the database-level admission-number guarantee
//                 unique partial (instituteId, dedupeKey) — duplicate prevention under concurrency
//   counters      unique (instituteId, key)              — the atomic admission-number sequence
//
//   node server/scripts/migrate-students.js [--dry-run]
//
//   • idempotent: a second run changes nothing (the replay test runs it twice and from an empty database);
//   • --dry-run reports what WOULD be created / dropped and writes nothing: no index, no document (Mongoose itself may create an EMPTY collection
//     when a model is first used — `autoCreate` — which is not this script and holds no data);
//   • it never creates, edits or deletes a student record, and never converts login accounts: users with role "student" are COUNTED so the
//     operator knows they exist, but they carry no admission data or branch and are not turned into records (see docs/modules/module-09/ENROLLMENT.md).
//
// NEVER point this at a database you have not backed up.

const path = require('path');
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Student = require('../src/models/Student');
const StudentEvent = require('../src/models/StudentEvent');
const Counter = require('../src/models/Counter');

const MODELS = [Student, Counter, StudentEvent];

/**
 * @param {{ dryRun?: boolean }} [options]
 * @returns {Promise<{ dryRun: boolean,
 *                     collections: Record<string, { toCreate: string[], toDrop: string[], indexes: string[] }>,
 *                     studentAccounts: number, indexesSynced: boolean }>}
 */
const migrateStudents = async ({ dryRun = false } = {}) => {
  const report = { dryRun, collections: {}, studentAccounts: 0, indexesSynced: false };

  for (const model of MODELS) {
    const name = model.collection.collectionName;
    const diff = await model.diffIndexes();
    // diffIndexes() names an index to create by its KEY; the schema knows its name
    const declared = new Map(model.schema.indexes().map(([fields, options]) => [JSON.stringify(fields), options.name]));
    report.collections[name] = {
      toCreate: diff.toCreate.map((key) => declared.get(JSON.stringify(key)) || JSON.stringify(key)).sort(),
      toDrop: [...diff.toDrop].sort(),
      indexes: [],
    };
  }

  report.studentAccounts = await User.countDocuments({ role: 'student' });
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

module.exports = { migrateStudents, MODELS };

// ─── CLI ──────────────────────────────────────────────────────────────────────
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '../.env') });
  const dryRun = process.argv.includes('--dry-run');

  (async () => {
    if (!process.env.MONGODB_URI) {
      console.error('MONGODB_URI not set. Copy server/.env.example to server/.env');
      process.exit(1);
    }
    // autoIndex off: this script owns the student indexes, Mongoose must not race it on connect.
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false });
    const report = await migrateStudents({ dryRun });
    console.log(`[migrate-students]${dryRun ? ' (dry run — nothing written)' : ''}`, JSON.stringify(report, null, 2));
    await mongoose.connection.close();
  })().catch((err) => {
    console.error('[migrate-students] failed:', err.message);
    process.exit(1);
  });
}
