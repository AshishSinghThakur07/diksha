-- ============================================================================
-- Migration: 00005_create_functions_and_triggers.sql
-- Description: Creates utility trigger functions and triggers for automated timestamping
--              and profile provisioning.
-- ============================================================================

-- 1. Timestamp update trigger function
CREATE OR REPLACE FUNCTION public.fn_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.fn_set_updated_at() IS 'Automatically maintains updated_at timestamp on record modification.';

-- 2. Auth user profile creation trigger function
CREATE OR REPLACE FUNCTION public.fn_handle_auth_user_created()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_full_name TEXT;
    v_preferred_lang TEXT;
BEGIN
    -- Extract full name from raw_user_meta_data or default to email prefix
    v_full_name := COALESCE(
        NEW.raw_user_meta_data->>'full_name',
        NEW.raw_user_meta_data->>'name',
        split_part(NEW.email, '@', 1),
        'User'
    );

    -- Extract preferred language (defaulting to 'en' if absent or invalid)
    v_preferred_lang := COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'en');
    IF v_preferred_lang NOT IN ('en', 'hi') THEN
        v_preferred_lang := 'en';
    END IF;

    INSERT INTO public.profiles (
        auth_user_id,
        full_name,
        email,
        phone,
        preferred_language
    ) VALUES (
        NEW.id,
        v_full_name,
        NEW.email,
        NEW.phone,
        v_preferred_lang
    )
    ON CONFLICT (auth_user_id) DO NOTHING;

    RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.fn_handle_auth_user_created() IS 'Automatically provisions a public.profiles record when a new user signs up via Supabase Auth.';

-- 3. Attach updated_at triggers to all core tables
DROP TRIGGER IF EXISTS trg_set_updated_at_institutes ON public.institutes;
CREATE TRIGGER trg_set_updated_at_institutes
    BEFORE UPDATE ON public.institutes
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at_branches ON public.branches;
CREATE TRIGGER trg_set_updated_at_branches
    BEFORE UPDATE ON public.branches
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at_profiles ON public.profiles;
CREATE TRIGGER trg_set_updated_at_profiles
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at_institute_memberships ON public.institute_memberships;
CREATE TRIGGER trg_set_updated_at_institute_memberships
    BEFORE UPDATE ON public.institute_memberships
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_set_updated_at();

DROP TRIGGER IF EXISTS trg_set_updated_at_branch_memberships ON public.branch_memberships;
CREATE TRIGGER trg_set_updated_at_branch_memberships
    BEFORE UPDATE ON public.branch_memberships
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_set_updated_at();

-- 4. Attach auth.users trigger
-- Note: Requires execution by postgres / supabase_admin role in Supabase environment
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'auth' AND table_name = 'users'
    ) THEN
        DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
        CREATE TRIGGER trg_on_auth_user_created
            AFTER INSERT ON auth.users
            FOR EACH ROW
            EXECUTE FUNCTION public.fn_handle_auth_user_created();
    END IF;
END $$;
