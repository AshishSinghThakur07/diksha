-- ============================================================================
-- Migration: 00004_create_profiles_and_memberships.sql
-- Description: Creates profiles, institute_memberships, and branch_memberships tables.
-- ============================================================================

-- 1. Profiles Table (Application-level user profile linked to auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    avatar_url TEXT,
    preferred_language TEXT NOT NULL DEFAULT 'en',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_profiles_full_name_non_empty CHECK (length(trim(full_name)) > 0),
    CONSTRAINT chk_profiles_preferred_language CHECK (preferred_language IN ('en', 'hi'))
);

COMMENT ON TABLE public.profiles IS 'Application user profiles linked 1:1 to Supabase auth.users.';
COMMENT ON COLUMN public.profiles.auth_user_id IS 'Immutable link to Supabase Auth identity.';
COMMENT ON COLUMN public.profiles.preferred_language IS 'User interface language preference: en (English) or hi (Hindi).';

-- 2. Institute Memberships Table (Scoping users to institutes with designated roles)
CREATE TABLE IF NOT EXISTS public.institute_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    institute_id UUID NOT NULL REFERENCES public.institutes(id) ON DELETE RESTRICT,
    role TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_memberships_role CHECK (role IN (
        'SUPER_ADMIN',
        'INSTITUTE_ADMIN',
        'BRANCH_ADMIN',
        'TUTOR',
        'STUDENT',
        'PARENT'
    )),
    CONSTRAINT chk_memberships_status CHECK (status IN ('active', 'inactive', 'suspended', 'invited')),
    CONSTRAINT uq_membership_profile_institute_role UNIQUE (profile_id, institute_id, role)
);

COMMENT ON TABLE public.institute_memberships IS 'Associates a user profile with an institute, conferring a specific organizational role.';
COMMENT ON COLUMN public.institute_memberships.institute_id IS 'Institute to which the membership belongs. Deletion is restricted.';
COMMENT ON COLUMN public.institute_memberships.role IS 'Assigned role within the institute hierarchy.';

-- 3. Branch Memberships Table (Scoping institute members to specific branches)
CREATE TABLE IF NOT EXISTS public.branch_memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    institute_membership_id UUID NOT NULL REFERENCES public.institute_memberships(id) ON DELETE CASCADE,
    branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT chk_branch_memberships_status CHECK (status IN ('active', 'inactive', 'suspended')),
    CONSTRAINT uq_branch_membership UNIQUE (institute_membership_id, branch_id)
);

COMMENT ON TABLE public.branch_memberships IS 'Assigns an institute membership to specific physical/logical branch locations.';
