# Supabase Backup & Recovery Strategy

This document outlines the operational backup architecture, Point-in-Time Recovery (PITR) strategy, and disaster recovery procedures for the DIKSHA database.

## 1. Backup Tiers & Supabase Architecture

> [!IMPORTANT]
> **Status Disclosure**: Automated daily backups and continuous WAL archiving depend on the active Supabase project tier. In local development or free test projects, automated backups are not pre-provisioned by default and must be performed via manual dumps.

| Environment | Tier | Backup Mechanism | Retention Period | Recovery Target |
| :--- | :--- | :--- | :--- | :--- |
| **Local Development** | Docker / CLI | Manual `pg_dump` export | Ephemeral / Git migrations | Reset to clean migration state |
| **Staging** | Supabase Pro / Free | Daily automated snapshot | 7 Days | RPO: 24 hours, RTO: < 2 hours |
| **Production** | Supabase Pro + PITR | Continuous WAL archiving + Physical Snapshots | 7 to 30 Days | RPO: < 2 minutes, RTO: < 30 minutes |

## 2. Disaster Recovery Scenarios

### Scenario 1: Accidental Schema Corruption or Bad Migration
- **Remediation**: 
  1. Roll forward using a tested compensatory migration script.
  2. If data corruption occurred, perform Point-in-Time Recovery (PITR) to a timestamp 60 seconds prior to the faulty migration execution.

### Scenario 2: Total Project Loss
- **Remediation**:
  1. Provision a clean Supabase project.
  2. Execute the versioned migrations in `database/migrations/` sequentially (`00001` through `00007`).
  3. Restore production data from the latest verified `pg_dump` archive.

## 3. Manual Backup Procedure (CLI)

```bash
# Full schema + data dump
pg_dump -h db.[PROJECT_REF].supabase.co -U postgres -d postgres -F c -b -v -f "backup_$(date +%Y%m%d_%H%M%S).dump"

# Restore command into clean target
pg_restore -h db.[NEW_PROJECT_REF].supabase.co -U postgres -d postgres -v "backup_[TIMESTAMP].dump"
```

## 4. Backup Verification Protocol
1. Quarterly restoration drill into an isolated staging environment.
2. Automated schema validation comparing restored database against `database/migrations/`.
3. Checksum verification of dumped assets before storage in secure, encrypted secondary cloud storage.
