# DIKSHA database

DIKSHA uses PostgreSQL 15 or later. Express obtains a connection pool from the `pg` package. Mongoose models continue to supply validation, serialization, middleware and the query interface used by the services. The adapter in `server/src/database` maps these operations to PostgreSQL. Complex aggregation stages can also run in the Node process.

The versioned SQL in `server/migrations/postgresql` defines 73 application tables and their keys. Public identifiers are 24-character hexadecimal strings. Tenant-owned rows carry an institute identifier, and composite foreign keys enforce tenant consistency on mapped relationships. Application authorization still scopes each request. Embedded arrays and objects use JSONB, file bytes use bytea, and timestamp columns retain time-zone information.

## Fresh installation

1. Create a database owned by the application user. Set `DATABASE_URL` in `server/.env`.
2. In `server`, run `npm run migrate`. The migration runner records applied SQL files in `schema_migrations` and serializes concurrent startup attempts. The API runs the same check on startup.
3. On a dedicated development database, run `npm run seed`. The seed replaces demo records and checks isolation between the two example institutes.
4. Set `TEST_DATABASE_URL` to a dedicated test database before running `npm test`. Each backend test file that needs persistence gets its own schema.

The SQL definitions are authoritative for indexes and referential integrity. Historical module audit reports describe the implementation at the time of each audit.
