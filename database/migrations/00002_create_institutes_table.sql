-- ============================================================================
-- Migration: 00002_create_institutes_table.sql
-- Description: Creates the core institutes table (root tenant entity).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.institutes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    logo_url TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_institutes_name_non_empty CHECK (length(trim(name)) > 0),
    CONSTRAINT chk_institutes_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    CONSTRAINT chk_institutes_status CHECK (status IN ('active', 'inactive', 'suspended')),
    CONSTRAINT uq_institutes_slug UNIQUE (slug)
);

COMMENT ON TABLE public.institutes IS 'Root multi-tenant entity representing coaching centers / institutes.';
COMMENT ON COLUMN public.institutes.id IS 'Primary UUID key of the coaching institute.';
COMMENT ON COLUMN public.institutes.slug IS 'Unique URL identifier for the institute (lowercase alphanumeric + hyphens).';
COMMENT ON COLUMN public.institutes.status IS 'Lifecycle status: active, inactive, suspended.';
COMMENT ON COLUMN public.institutes.settings IS 'Tenant-level configuration flags, brand colors, and preferences.';
