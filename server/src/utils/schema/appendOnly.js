// server/src/utils/schema/appendOnly.js
// Append-only collections (audit trails): a record is written once and never changed or removed through the ODM.
//
//   schema.plugin(appendOnly);
//
// Updates, replacements and deletes — query-style (updateOne, findOneAndUpdate, deleteMany …) and document-style
// (save() on an existing document, remove/deleteOne) — throw. Only inserts (create / insertMany / new + save) work.
//
// Scope note: this is a guard against application bugs and misuse, not a database privilege. Raw `Model.collection.*` access
// bypasses it by design (tests use it to reset state); in production the application's database user should not be
// granted update/remove on these collections if the platform wants hard guarantees.

class AppendOnlyError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AppendOnlyError';
    this.statusCode = 500; // programmer error — never user-facing
  }
}

const MUTATING_QUERIES = [
  'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace',
  'deleteOne', 'deleteMany', 'findOneAndDelete',
];

const appendOnly = (schema) => {
  schema.pre(MUTATING_QUERIES, function refuseQueryMutation() {
    throw new AppendOnlyError(`${this.model.modelName} is append-only: ${this.op} is not allowed.`);
  });

  schema.pre('save', function refuseDocumentUpdate(next) {
    if (!this.isNew) return next(new AppendOnlyError(`${this.constructor.modelName} is append-only: existing records cannot be changed.`));
    return next();
  });

  schema.pre('deleteOne', { document: true, query: false }, function refuseDocumentDelete() {
    throw new AppendOnlyError(`${this.constructor.modelName} is append-only: records cannot be deleted.`);
  });
};

module.exports = appendOnly;
module.exports.AppendOnlyError = AppendOnlyError;
