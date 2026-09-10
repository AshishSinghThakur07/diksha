-- ============================================================================
-- Migration: 00003_create_branches_table.sql
-- Description: Creates the branches table representing physical/logical branches of an institute.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.branches (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE RESTRICT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    address TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_branches_name_non_empty CHECK (length(trim(name)) > 0),
    CONSTRAINT chk_branches_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    CONSTRAINT chk_branches_status CHECK (status IN ('active', 'inactive', 'suspended')),
    CONSTRAINT uq_branches_slug_per_institute UNIQUE (institute_id, slug)
);

COMMENT ON TABLE public.branches IS 'Physical or logical branch locations belonging to an institute.';
COMMENT ON COLUMN public.branches.institute_id IS 'Foreign key linking branch to parent institute. Uses RESTRICT on delete.';
COMMENT ON COLUMN public.branches.slug IS 'Branch slug unique within the scope of its parent institute.';
