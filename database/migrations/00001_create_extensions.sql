-- ============================================================================
-- Migration: 00001_create_extensions.sql
-- Description: Enables necessary PostgreSQL extensions for UUID and crypto ops.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
