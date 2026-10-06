// server/src/utils/schema/tenantScope.js
// Tenant-scope guard for Mongoose models — DIKSHA's data-layer stand-in for row-level security.
//
// MongoDB has no RLS. This plugin makes tenant isolation a property of the MODEL instead of a
// convention every query author must remember: a query or aggregation on a scoped model that does
// not declare its tenant THROWS (deny by default) instead of silently reading across tenants.
//
// Usage:
//   schema.plugin(tenantScope);                       // in the model file
//   Branch.find({ status: 'active' }).byTenant(id)    // scoped; the filter becomes {$and:[{instituteId:id}, …]}
//   Branch.find({ _id }).byTenant(id)                 // a client-supplied filter can never widen the scope
//   Branch.find({}).unscoped()                        // explicit platform-level bypass (SUPER_ADMIN code paths only)
//   Branch.aggregate([...]).option({ tenantId: id })  // aggregate: a leading $match is prepended
//
// Not covered (documented, intentionally): Model.create()/doc.save() — the service layer sets the tenant
// from the authenticated user and `instituteId` is `immutable`; and raw `Model.collection.*` access.

const mongoose = require('mongoose');

class TenantScopeError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TenantScopeError';
    this.statusCode = 500; // programmer error — never user-facing
  }
}

const FILTER_OPERATIONS = [
  'find',
  'findOne',
  'findOneAndUpdate',
  'findOneAndDelete',
  'findOneAndReplace',
  'updateOne',
  'updateMany',
  'replaceOne',
  'deleteOne',
  'deleteMany',
  'countDocuments',
  'distinct',
];

const OBJECT_ID_SHAPE = /^[a-f\d]{24}$/i;

const toTenantObjectId = (tenantId) => {
  if (tenantId instanceof mongoose.Types.ObjectId) return tenantId;
  if (typeof tenantId === 'string' && OBJECT_ID_SHAPE.test(tenantId)) {
    return new mongoose.Types.ObjectId(tenantId);
  }
  return null;
};

/**
 * @param {mongoose.Schema} schema
 * @param {{ field?: string }} [options] - tenant field name (default "instituteId")
 */
const tenantScope = (schema, { field = 'instituteId' } = {}) => {
  const scopeFor = (options, label) => {
    if (options.skipTenantScope === true) return null;

    const tenant = toTenantObjectId(options.tenantId);
    if (!tenant) {
      throw new TenantScopeError(
        `${label} ran without a valid tenant. Use .byTenant(instituteId) (or .unscoped() for platform code).`
      );
    }
    return tenant;
  };

  // ── Query helpers ───────────────────────────────────────────────────────────
  schema.query.byTenant = function byTenant(tenantId) {
    return this.setOptions({ tenantId });
  };
  schema.query.unscoped = function unscoped() {
    return this.setOptions({ skipTenantScope: true });
  };

  // ── Queries ─────────────────────────────────────────────────────────────────
  schema.pre(FILTER_OPERATIONS, function enforceTenantOnQuery() {
    const tenant = scopeFor(this.getOptions(), `${this.model.modelName}.${this.op}`);
    if (!tenant) return;
    // $and keeps a hostile/accidental filter on the tenant field from widening the scope.
    this.setQuery({ $and: [{ [field]: tenant }, this.getFilter()] });
  });

  // estimatedDocumentCount() cannot be filtered, so it can never be tenant scoped.
  schema.pre('estimatedDocumentCount', function refuseUnscopedEstimate() {
    if (this.getOptions().skipTenantScope !== true) {
      throw new TenantScopeError(
        `${this.model.modelName}.estimatedDocumentCount cannot be tenant scoped. Use countDocuments().byTenant().`
      );
    }
  });

  // ── Aggregations ────────────────────────────────────────────────────────────
  schema.pre('aggregate', function enforceTenantOnAggregate() {
    const tenant = scopeFor(this.options || {}, `${this._model.modelName}.aggregate`);
    if (!tenant) return;
    this.pipeline().unshift({ $match: { [field]: tenant } });
  });
};

module.exports = tenantScope;
module.exports.TenantScopeError = TenantScopeError;
