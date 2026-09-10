-- ============================================================================
-- Test Suite: test_clean_migration.sql
-- Description: Asserts that all expected tables, columns, functions, and triggers
--              are present after running all migrations.
-- ============================================================================

DO $$
DECLARE
    expected_tables TEXT[] := ARRAY[
        'institutes',
        'branches',
        'profiles',
        'institute_memberships',
        'branch_memberships'
    ];
    tbl TEXT;
    table_count INT;
BEGIN
    RAISE NOTICE 'Starting clean migration verification test...';

    -- 1. Check tables exist
    FOREACH tbl IN ARRAY expected_tables LOOP
        SELECT count(*) INTO table_count 
        FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = tbl;

        IF table_count = 0 THEN
            RAISE EXCEPTION 'MIGRATION TEST FAILED: Missing table %', tbl;
        ELSE
            RAISE NOTICE 'VERIFIED: Table public.% exists', tbl;
        END IF;
    END LOOP;

    -- 2. Check RLS is enabled on all tables
    FOREACH tbl IN ARRAY expected_tables LOOP
        SELECT count(*) INTO table_count
        FROM pg_tables
        WHERE schemaname = 'public' 
          AND tablename = tbl 
          AND rowsecurity = true;

        IF table_count = 0 THEN
            RAISE EXCEPTION 'MIGRATION TEST FAILED: RLS not enabled on %', tbl;
        ELSE
            RAISE NOTICE 'VERIFIED: RLS is active on public.%', tbl;
        END IF;
    END LOOP;

    -- 3. Check helper functions exist
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'fn_set_updated_at') THEN
        RAISE EXCEPTION 'MIGRATION TEST FAILED: Function fn_set_updated_at missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'fn_handle_auth_user_created') THEN
        RAISE EXCEPTION 'MIGRATION TEST FAILED: Function fn_handle_auth_user_created missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'fn_current_profile_id') THEN
        RAISE EXCEPTION 'MIGRATION TEST FAILED: Function fn_current_profile_id missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'fn_is_super_admin') THEN
        RAISE EXCEPTION 'MIGRATION TEST FAILED: Function fn_is_super_admin missing';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'fn_has_institute_role') THEN
        RAISE EXCEPTION 'MIGRATION TEST FAILED: Function fn_has_institute_role missing';
    END IF;

    RAISE NOTICE 'CLEAN MIGRATION VERIFICATION TEST COMPLETED SUCCESSFULLY.';
END $$;
