-- ============================================================================
-- Migration: 00006_enable_rls_and_policies.sql
-- Description: Enables Row Level Security (RLS) on all core tables and creates
--              tenant isolation and RBAC access policies.
-- ============================================================================

-- 1. Enable RLS on all tables
ALTER TABLE public.institutes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.institute_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_memberships ENABLE ROW LEVEL SECURITY;

-- 2. Helper Security Functions (to avoid RLS recursion and enhance performance)

-- Returns current user's profile ID
CREATE OR REPLACE FUNCTION public.fn_current_profile_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
$$;

-- Checks if current user is SUPER_ADMIN
CREATE OR REPLACE FUNCTION public.fn_is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 
        FROM public.institute_memberships m
        JOIN public.profiles p ON m.profile_id = p.id
        WHERE p.auth_user_id = auth.uid()
          AND m.role = 'SUPER_ADMIN'
          AND m.status = 'active'
    );
$$;

-- Checks if current user has an active membership with one of the allowed roles in given institute
CREATE OR REPLACE FUNCTION public.fn_has_institute_role(target_institute_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.institute_memberships m
        JOIN public.profiles p ON m.profile_id = p.id
        WHERE p.auth_user_id = auth.uid()
          AND m.institute_id = target_institute_id
          AND m.role = ANY(allowed_roles)
          AND m.status = 'active'
    );
$$;

-- ============================================================================
-- 3. Policies for `institutes`
-- ============================================================================

-- SELECT: Members of the institute or SUPER_ADMIN
CREATE POLICY policy_institutes_select ON public.institutes
    FOR SELECT
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        id IN (
            SELECT m.institute_id 
            FROM public.institute_memberships m
            WHERE m.profile_id = public.fn_current_profile_id()
              AND m.status = 'active'
        )
    );

-- INSERT: Only SUPER_ADMIN can create institutes
CREATE POLICY policy_institutes_insert ON public.institutes
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.fn_is_super_admin()
    );

-- UPDATE: SUPER_ADMIN or INSTITUTE_ADMIN of this institute
CREATE POLICY policy_institutes_update ON public.institutes
    FOR UPDATE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(id, ARRAY['INSTITUTE_ADMIN'])
    )
    WITH CHECK (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(id, ARRAY['INSTITUTE_ADMIN'])
    );

-- DELETE: Only SUPER_ADMIN can delete institutes
CREATE POLICY policy_institutes_delete ON public.institutes
    FOR DELETE
    TO authenticated
    USING (
        public.fn_is_super_admin()
    );

-- ============================================================================
-- 4. Policies for `branches`
-- ============================================================================

-- SELECT: Active members of the parent institute or SUPER_ADMIN
CREATE POLICY policy_branches_select ON public.branches
    FOR SELECT
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        institute_id IN (
            SELECT m.institute_id 
            FROM public.institute_memberships m
            WHERE m.profile_id = public.fn_current_profile_id()
              AND m.status = 'active'
        )
    );

-- INSERT: SUPER_ADMIN or INSTITUTE_ADMIN of the parent institute
CREATE POLICY policy_branches_insert ON public.branches
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- UPDATE: SUPER_ADMIN or INSTITUTE_ADMIN
CREATE POLICY policy_branches_update ON public.branches
    FOR UPDATE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    )
    WITH CHECK (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- DELETE: SUPER_ADMIN or INSTITUTE_ADMIN
CREATE POLICY policy_branches_delete ON public.branches
    FOR DELETE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- ============================================================================
-- 5. Policies for `profiles`
-- ============================================================================

-- SELECT: Own profile, shared institute members, or SUPER_ADMIN
CREATE POLICY policy_profiles_select ON public.profiles
    FOR SELECT
    TO authenticated
    USING (
        auth_user_id = auth.uid() OR
        public.fn_is_super_admin() OR
        id IN (
            SELECT m2.profile_id
            FROM public.institute_memberships m1
            JOIN public.institute_memberships m2 ON m1.institute_id = m2.institute_id
            WHERE m1.profile_id = public.fn_current_profile_id()
              AND m1.status = 'active'
        )
    );

-- INSERT: User can insert their own profile
CREATE POLICY policy_profiles_insert ON public.profiles
    FOR INSERT
    TO authenticated
    WITH CHECK (
        auth_user_id = auth.uid() OR
        public.fn_is_super_admin()
    );

-- UPDATE: User can update their own profile, or SUPER_ADMIN
CREATE POLICY policy_profiles_update ON public.profiles
    FOR UPDATE
    TO authenticated
    USING (
        auth_user_id = auth.uid() OR
        public.fn_is_super_admin()
    )
    WITH CHECK (
        auth_user_id = auth.uid() OR
        public.fn_is_super_admin()
    );

-- DELETE: Only SUPER_ADMIN
CREATE POLICY policy_profiles_delete ON public.profiles
    FOR DELETE
    TO authenticated
    USING (
        public.fn_is_super_admin()
    );

-- ============================================================================
-- 6. Policies for `institute_memberships`
-- ============================================================================

-- SELECT: Own membership, institute admin, or SUPER_ADMIN
CREATE POLICY policy_institute_memberships_select ON public.institute_memberships
    FOR SELECT
    TO authenticated
    USING (
        profile_id = public.fn_current_profile_id() OR
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- INSERT: INSTITUTE_ADMIN of the institute or SUPER_ADMIN
CREATE POLICY policy_institute_memberships_insert ON public.institute_memberships
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- UPDATE: INSTITUTE_ADMIN of the institute or SUPER_ADMIN
CREATE POLICY policy_institute_memberships_update ON public.institute_memberships
    FOR UPDATE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    )
    WITH CHECK (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- DELETE: INSTITUTE_ADMIN of the institute or SUPER_ADMIN
CREATE POLICY policy_institute_memberships_delete ON public.institute_memberships
    FOR DELETE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        public.fn_has_institute_role(institute_id, ARRAY['INSTITUTE_ADMIN'])
    );

-- ============================================================================
-- 7. Policies for `branch_memberships`
-- ============================================================================

-- SELECT: Own membership, institute/branch admin, or SUPER_ADMIN
CREATE POLICY policy_branch_memberships_select ON public.branch_memberships
    FOR SELECT
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        institute_membership_id IN (
            SELECT id FROM public.institute_memberships
            WHERE profile_id = public.fn_current_profile_id()
        ) OR
        branch_id IN (
            SELECT b.id FROM public.branches b
            WHERE public.fn_has_institute_role(b.institute_id, ARRAY['INSTITUTE_ADMIN'])
        )
    );

-- INSERT: INSTITUTE_ADMIN of branch's institute or SUPER_ADMIN
CREATE POLICY policy_branch_memberships_insert ON public.branch_memberships
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.fn_is_super_admin() OR
        EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = branch_id
              AND public.fn_has_institute_role(b.institute_id, ARRAY['INSTITUTE_ADMIN'])
        )
    );

-- UPDATE: INSTITUTE_ADMIN of branch's institute or SUPER_ADMIN
CREATE POLICY policy_branch_memberships_update ON public.branch_memberships
    FOR UPDATE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = branch_id
              AND public.fn_has_institute_role(b.institute_id, ARRAY['INSTITUTE_ADMIN'])
        )
    )
    WITH CHECK (
        public.fn_is_super_admin() OR
        EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = branch_id
              AND public.fn_has_institute_role(b.institute_id, ARRAY['INSTITUTE_ADMIN'])
        )
    );

-- DELETE: INSTITUTE_ADMIN of branch's institute or SUPER_ADMIN
CREATE POLICY policy_branch_memberships_delete ON public.branch_memberships
    FOR DELETE
    TO authenticated
    USING (
        public.fn_is_super_admin() OR
        EXISTS (
            SELECT 1 FROM public.branches b
            WHERE b.id = branch_id
              AND public.fn_has_institute_role(b.institute_id, ARRAY['INSTITUTE_ADMIN'])
        )
    );
