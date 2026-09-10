# Database Migration Strategy

This document establishes the migration lifecycle, versioning guidelines, execution procedures, and rollback standards for DIKSHA.

## 1. Migration File Structure
All schema changes are tracked as forward-only, idempotent SQL scripts located in:
```
database/migrations/
```
Naming standard:
```
[sequence-or-timestamp]_[description].sql
```
For foundational modules, a deterministic zero-padded sequence is used:
- `00001_create_extensions.sql`
- `00002_create_institutes_table.sql`
- `00003_create_branches_table.sql`
- `00004_create_profiles_and_memberships.sql`
- `00005_create_functions_and_triggers.sql`
- `00006_enable_rls_and_policies.sql`
- `00007_create_indexes.sql`

For ad-hoc feature modules starting in Module 03+, migrations can optionally use the timestamp convention: `YYYYMMDDHHMMSS_[description].sql`.

## 2. Migration Principles
1. **Never Edit Past Applied Migrations**: Once a migration has been applied to staging or production, it is immutable. Corrections must be delivered as a subsequent migration.
2. **Idempotency**: Use `IF NOT EXISTS`, `OR REPLACE`, and conditional blocks (`DO $$ ... $$`) where feasible to ensure rerunning migrations on test containers is deterministic.
3. **Zero Secrets in Migrations**: Never embed API keys, service role tokens, passwords, or production encryption salts inside SQL scripts.
4. **Data vs. Schema**: DDL (Schema) belongs in `database/migrations/`. Test/mock data belongs in `database/seeds/`.

## 3. Migration Execution

### Local Development / Supabase CLI:
```bash
# Push pending migrations to connected Supabase instance
npx supabase db push

# Re-run clean migration pipeline on local test container
npx supabase db reset
```

### Staging & Production Deployment:
1. Migrations are reviewed and merged via Pull Request.
2. The CI/CD deployment pipeline executes `supabase db push` against the target environment using the authorized Supabase Service Role key.
3. Schema integrity checks and verification queries run immediately post-migration.

## 4. Rollback Strategy
- In standard production environments, avoid running destructive reverse migrations automatically.
- Deliver rollbacks as forward compensatory migrations (e.g. `00008_revert_feature_x.sql`).
