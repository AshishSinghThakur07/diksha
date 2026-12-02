# PostgreSQL indexes

The identity migration defines the unique institute slug, per-institute contact details and identity lookup indexes. The domain migration defines the per-tenant compound indexes, uniqueness rules and partial indexes used by application models. The search migration adds GIN indexes for text search and selected JSONB arrays.

Run this query in the application schema to inspect the deployed definitions.

```sql
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = current_schema()
ORDER BY tablename, indexname;
```

Add future index changes through a numbered SQL migration. The application deliberately disables automatic Mongoose index creation. The integration tests exercise duplicate detection, partial uniqueness and physical PostgreSQL indexes.
