-- Run as the schema owner after migrating. Supply the runtime role via psql -v runtime_role=...
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"runtime_role";
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"runtime_role";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"runtime_role";
REVOKE INSERT, UPDATE, DELETE ON schema_migrations FROM :"runtime_role";
REVOKE UPDATE, DELETE ON platform_events FROM :"runtime_role";
