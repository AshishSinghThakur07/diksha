-- ============================================================================
-- Test Suite: test_rls_scenarios.sql
-- Description: Asserts Row Level Security policies enforce multi-tenant isolation
--              and reject cross-tenant reads, writes, and unauthenticated queries.
-- ============================================================================

-- Setup test identities:
-- Institute A: 11111111-aaaa-aaaa-aaaa-111111111111
-- Institute B: 22222222-bbbb-bbbb-bbbb-222222222222
-- User Alice: Member of Institute A (auth uid: 00000000-aaaa-0000-0000-000000000001)
-- User Bob:   Member of Institute B (auth uid: 00000000-bbbb-0000-0000-000000000002)

DO $$
DECLARE
    inst_a UUID := '11111111-aaaa-aaaa-aaaa-111111111111';
    inst_b UUID := '22222222-bbbb-bbbb-bbbb-222222222222';
    user_alice_auth UUID := '00000000-aaaa-0000-0000-000000000001';
    user_bob_auth   UUID := '00000000-bbbb-0000-0000-000000000002';
    profile_alice   UUID := gen_random_uuid();
    profile_bob     UUID := gen_random_uuid();
    branch_a        UUID := gen_random_uuid();
    branch_b        UUID := gen_random_uuid();
    query_count     INT;
BEGIN
    RAISE NOTICE 'Initializing RLS test fixture data...';

    -- Create test institutes
    INSERT INTO public.institutes (id, name, slug) VALUES (inst_a, 'RLS Test Institute A', 'rls-test-inst-a') ON CONFLICT DO NOTHING;
    INSERT INTO public.institutes (id, name, slug) VALUES (inst_b, 'RLS Test Institute B', 'rls-test-inst-b') ON CONFLICT DO NOTHING;

    -- Create test branches
    INSERT INTO public.branches (id, institute_id, name, slug) VALUES (branch_a, inst_a, 'Branch A', 'branch-a') ON CONFLICT DO NOTHING;
    INSERT INTO public.branches (id, institute_id, name, slug) VALUES (branch_b, inst_b, 'Branch B', 'branch-b') ON CONFLICT DO NOTHING;

    -- Create test profiles
    INSERT INTO public.profiles (id, auth_user_id, full_name, email) VALUES (profile_alice, user_alice_auth, 'Alice Student', 'alice@test.a') ON CONFLICT DO NOTHING;
    INSERT INTO public.profiles (id, auth_user_id, full_name, email) VALUES (profile_bob, user_bob_auth, 'Bob Student', 'bob@test.b') ON CONFLICT DO NOTHING;

    -- Create memberships
    INSERT INTO public.institute_memberships (profile_id, institute_id, role) VALUES (profile_alice, inst_a, 'STUDENT') ON CONFLICT DO NOTHING;
    INSERT INTO public.institute_memberships (profile_id, institute_id, role) VALUES (profile_bob, inst_b, 'STUDENT') ON CONFLICT DO NOTHING;

    -- ========================================================================
    -- SCENARIO A: Legitimate Institute Read
    -- Alice (Institute A) should be able to see Institute A and Branch A
    -- ========================================================================
    PERFORM set_config('request.jwt.claim.sub', user_alice_auth::text, true);
    PERFORM set_config('role', 'authenticated', true);

    SELECT count(*) INTO query_count FROM public.institutes WHERE id = inst_a;
    IF query_count <> 1 THEN
        RAISE EXCEPTION 'RLS SCENARIO A FAILED: Alice cannot read her own institute';
    END IF;

    SELECT count(*) INTO query_count FROM public.branches WHERE institute_id = inst_a;
    IF query_count <> 1 THEN
        RAISE EXCEPTION 'RLS SCENARIO A FAILED: Alice cannot read branches of her own institute';
    END IF;
    RAISE NOTICE 'VERIFIED: Scenario A (Legitimate Read) PASSED.';

    -- ========================================================================
    -- SCENARIO B: Cross-Tenant Read Attempt
    -- Alice (Institute A) attempts to read Institute B or Branch B -> Must return 0 rows
    -- ========================================================================
    SELECT count(*) INTO query_count FROM public.institutes WHERE id = inst_b;
    IF query_count > 0 THEN
        RAISE EXCEPTION 'RLS SCENARIO B FAILED: Alice read Institute B data!';
    END IF;

    SELECT count(*) INTO query_count FROM public.branches WHERE institute_id = inst_b;
    IF query_count > 0 THEN
        RAISE EXCEPTION 'RLS SCENARIO B FAILED: Alice read Branch B data!';
    END IF;
    RAISE NOTICE 'VERIFIED: Scenario B (Cross-Tenant Read Blocked) PASSED.';

    -- ========================================================================
    -- SCENARIO C: Cross-Tenant Mutation Attempt
    -- Alice (Student in Institute A) attempts to update Institute B
    -- ========================================================================
    UPDATE public.institutes SET name = 'Alice Was Here' WHERE id = inst_b;
    -- In PostgreSQL RLS, updating a non-visible row modifies 0 rows without error
    SELECT count(*) INTO query_count FROM public.institutes WHERE id = inst_b AND name = 'Alice Was Here';
    IF query_count > 0 THEN
        RAISE EXCEPTION 'RLS SCENARIO C FAILED: Alice successfully modified Institute B!';
    END IF;
    RAISE NOTICE 'VERIFIED: Scenario C (Cross-Tenant Mutation Blocked) PASSED.';

    -- ========================================================================
    -- SCENARIO D: Unauthenticated Access
    -- Anonymous user attempts to query institutes -> 0 rows returned
    -- ========================================================================
    PERFORM set_config('role', 'anon', true);
    PERFORM set_config('request.jwt.claim.sub', '', true);

    SELECT count(*) INTO query_count FROM public.institutes;
    IF query_count > 0 THEN
        RAISE EXCEPTION 'RLS SCENARIO D FAILED: Anonymous user was able to read institutes!';
    END IF;
    RAISE NOTICE 'VERIFIED: Scenario D (Anonymous Access Denied) PASSED.';

    -- Reset session
    PERFORM set_config('role', 'postgres', true);

    -- Cleanup test fixtures
    DELETE FROM public.branch_memberships WHERE branch_id IN (branch_a, branch_b);
    DELETE FROM public.institute_memberships WHERE institute_id IN (inst_a, inst_b);
    DELETE FROM public.branches WHERE id IN (branch_a, branch_b);
    DELETE FROM public.profiles WHERE id IN (profile_alice, profile_bob);
    DELETE FROM public.institutes WHERE id IN (inst_a, inst_b);

    RAISE NOTICE 'ALL RLS SCENARIO TESTS PASSED SUCCESSFULLY.';
END $$;
