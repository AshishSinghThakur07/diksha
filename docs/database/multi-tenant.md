# DIKSHA Multi-Tenant Architecture

## Principle
DIKSHA is a **shared-database, shared-schema** multi-tenant SaaS.

All institutes share the same MongoDB collections. Tenant isolation is enforced
at the **application layer** — every query for tenant-owned data must include
`instituteId` as a filter condition.

## How It Works

```
Institute A (id: AAA)     Institute B (id: BBB)
       |                         |
  Users (instituteId: AAA)  Users (instituteId: BBB)
  Batches (instituteId: AAA) Batches (instituteId: BBB)
       |                         |
       └──── Same MongoDB collection ────┘
```

## Tenant Context Flow

```
1. User logs in → JWT contains userId
2. auth.middleware extracts userId → attaches req.user
3. resolveTenant middleware:
   a. Reads req.user.instituteId
   b. Loads Institute from DB
   c. Verifies institute is active
   d. Attaches req.institute + req.instituteId to request
4. Every controller uses buildTenantQuery(req) as base for DB queries
5. Cross-tenant access returns HTTP 403
```

## Rules (Non-Negotiable)

1. Every institute-owned document MUST have an `instituteId` field
2. Every query on owned data MUST include `{ instituteId: req.instituteId }`
3. After fetching by ID, ALWAYS call `assertTenantOwnership(doc, req, res, next)`
4. Never rely on the frontend to filter tenant data
5. Never expose one institute's data to another institute

## Code Pattern

```js
// ✅ CORRECT — tenant-scoped query
const students = await User.find(buildTenantQuery(req, { role: 'student' }));

// ❌ WRONG — missing tenant scope
const students = await User.find({ role: 'student' });

// ✅ CORRECT — ownership check after findById
const batch = await Batch.findById(req.params.id);
assertTenantOwnership(batch, req, res, next);

// ❌ WRONG — no ownership check
const batch = await Batch.findById(req.params.id);
res.json(batch); // could be another institute's batch!
```

## Security Note
Direct ObjectId manipulation in the URL (e.g., changing `/api/batch/AAA` to
`/api/batch/BBB`) MUST NOT grant access to another institute's data.
The `assertTenantOwnership` check prevents this.
