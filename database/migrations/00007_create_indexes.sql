-- ============================================================================
-- Migration: 00007_create_indexes.sql
-- Description: Creates performance indexes for foreign keys, lookups, and RLS queries.
-- ============================================================================

-- 1. Institutes Table Indexes
CREATE INDEX IF NOT EXISTS idx_institutes_status 
    ON public.institutes(status);

-- 2. Branches Table Indexes
CREATE INDEX IF NOT EXISTS idx_branches_institute_id 
    ON public.branches(institute_id);

CREATE INDEX IF NOT EXISTS idx_branches_status 
    ON public.branches(status);

-- 3. Profiles Table Indexes
CREATE INDEX IF NOT EXISTS idx_profiles_auth_user_id 
    ON public.profiles(auth_user_id);

CREATE INDEX IF NOT EXISTS idx_profiles_email 
    ON public.profiles(email);

-- 4. Institute Memberships Table Indexes (Critical for RLS evaluation speed)
CREATE INDEX IF NOT EXISTS idx_institute_memberships_profile_id 
    ON public.institute_memberships(profile_id);

CREATE INDEX IF NOT EXISTS idx_institute_memberships_institute_id 
    ON public.institute_memberships(institute_id);

CREATE INDEX IF NOT EXISTS idx_institute_memberships_role 
    ON public.institute_memberships(role);

CREATE INDEX IF NOT EXISTS idx_institute_memberships_status 
    ON public.institute_memberships(status);

-- Composite index optimizing frequent RLS tenant checks: profile_id + institute_id + status
CREATE INDEX IF NOT EXISTS idx_institute_memberships_rls_check 
    ON public.institute_memberships(profile_id, institute_id, status)
    INCLUDE (role);

-- 5. Branch Memberships Table Indexes
CREATE INDEX IF NOT EXISTS idx_branch_memberships_membership_id 
    ON public.branch_memberships(institute_membership_id);

CREATE INDEX IF NOT EXISTS idx_branch_memberships_branch_id 
    ON public.branch_memberships(branch_id);

CREATE INDEX IF NOT EXISTS idx_branch_memberships_status 
    ON public.branch_memberships(status);
