-- ============================================================================
-- Test Suite: test_relationships_and_constraints.sql
-- Description: Asserts that database constraints (unique, check, foreign key)
--              properly reject invalid operations.
-- ============================================================================

-- 1. Test invalid institute slug format (uppercase / special characters)
DO $$
BEGIN
    BEGIN
        INSERT INTO public.institutes (name, slug) 
        VALUES ('Invalid Slug Institute', 'INVALID_SLUG!!');
        RAISE EXCEPTION 'CONSTRAINT TEST FAILED: Allowed invalid slug format';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'VERIFIED: Check constraint rejected invalid slug format.';
    END;
END $$;

-- 2. Test duplicate institute slug
DO $$
DECLARE
    test_id1 UUID := gen_random_uuid();
    test_id2 UUID := gen_random_uuid();
BEGIN
    INSERT INTO public.institutes (id, name, slug) 
    VALUES (test_id1, 'Slug Test 1', 'unique-slug-test');

    BEGIN
        INSERT INTO public.institutes (id, name, slug) 
        VALUES (test_id2, 'Slug Test 2', 'unique-slug-test');
        RAISE EXCEPTION 'CONSTRAINT TEST FAILED: Allowed duplicate institute slug';
    EXCEPTION
        WHEN unique_violation THEN
            RAISE NOTICE 'VERIFIED: Unique constraint rejected duplicate institute slug.';
    END;

    -- Cleanup test record
    DELETE FROM public.institutes WHERE id = test_id1;
END $$;

-- 3. Test orphan branch foreign key restriction
DO $$
BEGIN
    BEGIN
        INSERT INTO public.branches (institute_id, name, slug)
        VALUES ('00000000-0000-0000-0000-000000000000', 'Orphan Branch', 'orphan-branch');
        RAISE EXCEPTION 'CONSTRAINT TEST FAILED: Allowed branch with nonexistent institute_id';
    EXCEPTION
        WHEN foreign_key_violation THEN
            RAISE NOTICE 'VERIFIED: Foreign key constraint rejected orphaned branch.';
    END;
END $$;

-- 4. Test invalid membership role check constraint
DO $$
DECLARE
    inst_id UUID := gen_random_uuid();
    prof_id UUID := gen_random_uuid();
    auth_id UUID := gen_random_uuid();
BEGIN
    -- Setup temporary records
    INSERT INTO public.institutes (id, name, slug) VALUES (inst_id, 'Role Test Inst', 'role-test-inst');
    INSERT INTO public.profiles (id, auth_user_id, full_name) VALUES (prof_id, auth_id, 'Role Test User');

    BEGIN
        INSERT INTO public.institute_memberships (profile_id, institute_id, role)
        VALUES (prof_id, inst_id, 'UNAUTHORIZED_HACKER_ROLE');
        RAISE EXCEPTION 'CONSTRAINT TEST FAILED: Allowed illegal role';
    EXCEPTION
        WHEN check_violation THEN
            RAISE NOTICE 'VERIFIED: Check constraint rejected illegal role string.';
    END;

    -- Cleanup
    DELETE FROM public.profiles WHERE id = prof_id;
    DELETE FROM public.institutes WHERE id = inst_id;
END $$;

-- 5. Test ON DELETE RESTRICT on institute with active branch
DO $$
DECLARE
    inst_id UUID := gen_random_uuid();
    branch_id UUID := gen_random_uuid();
BEGIN
    INSERT INTO public.institutes (id, name, slug) VALUES (inst_id, 'Cascade Test Inst', 'cascade-test-inst');
    INSERT INTO public.branches (id, institute_id, name, slug) VALUES (branch_id, inst_id, 'Active Branch', 'active-branch');

    BEGIN
        DELETE FROM public.institutes WHERE id = inst_id;
        RAISE EXCEPTION 'CONSTRAINT TEST FAILED: Allowed deletion of institute with dependent branch!';
    EXCEPTION
        WHEN foreign_key_violation THEN
            RAISE NOTICE 'VERIFIED: ON DELETE RESTRICT prevented accidental deletion of institute with branches.';
    END;

    -- Clean up in proper order
    DELETE FROM public.branches WHERE id = branch_id;
    DELETE FROM public.institutes WHERE id = inst_id;
END $$;
