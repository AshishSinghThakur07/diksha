-- ============================================================================
-- Seed File: 001_development_seed.sql
-- Description: Deterministic development-only test fixtures for DIKSHA.
-- ENVIRONMENT: DEVELOPMENT ONLY - NEVER RUN IN PRODUCTION
-- ============================================================================

-- Guard against execution in production
DO $$
BEGIN
    IF current_setting('app.environment', true) = 'production' THEN
        RAISE EXCEPTION 'CANNOT RUN DEVELOPMENT SEEDS IN PRODUCTION ENVIRONMENT';
    END IF;
END $$;

-- 1. Create Test Institutes
INSERT INTO public.institutes (id, name, slug, logo_url, status, settings)
VALUES 
    ('11111111-1111-1111-1111-111111111111', 'Apex Coaching Kota', 'apex-kota', 'https://images.unsplash.com/photo-1546410531-bb4caa6b424d', 'active', '{"theme": "blue", "max_branches": 5}'::jsonb),
    ('22222222-2222-2222-2222-222222222222', 'Zenith Classes Delhi', 'zenith-delhi', 'https://images.unsplash.com/photo-1523050854058-8df90110c9f1', 'active', '{"theme": "indigo", "max_branches": 3}'::jsonb)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    slug = EXCLUDED.slug,
    settings = EXCLUDED.settings;

-- 2. Create Test Branches
INSERT INTO public.branches (id, institute_id, name, slug, address, status)
VALUES 
    -- Branches for Apex Coaching Kota
    ('aaaaaaaa-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Vigyan Nagar Campus', 'vigyan-nagar', 'Road No. 2, Vigyan Nagar, Kota, Rajasthan', 'active'),
    ('aaaaaaaa-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Indraprastha Campus', 'indraprastha', 'IP Industrial Area, Kota, Rajasthan', 'active'),

    -- Branches for Zenith Classes Delhi
    ('bbbbbbbb-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Kalu Sarai Centre', 'kalu-sarai', 'Near Hauz Khas Metro, Kalu Sarai, New Delhi', 'active')
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    address = EXCLUDED.address;

-- 3. Create Development Profiles
-- Note: In real auth flow, auth_user_id maps to auth.users. 
-- For development seeding, we generate reproducible mock UUIDs.
INSERT INTO public.profiles (id, auth_user_id, full_name, email, phone, preferred_language)
VALUES 
    -- Super Admin Profile
    ('99999999-9999-9999-9999-999999999999', '00000000-0000-0000-0000-000000000001', 'System Super Admin', 'superadmin@diksha.dev', '+919876543210', 'en'),

    -- Apex Institute Admin Profile
    ('a1111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'Rajesh Sharma (Apex Admin)', 'admin@apexkota.com', '+919876543211', 'en'),

    -- Apex Branch Admin Profile
    ('a2222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'Vikram Verma (Branch Admin)', 'branchadmin@apexkota.com', '+919876543212', 'en'),

    -- Apex Tutor Profile
    ('a3333333-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'Dr. Anand Kumar (Physics Tutor)', 'anand@apexkota.com', '+919876543213', 'en'),

    -- Apex Student Profile
    ('a4444444-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000005', 'Aarav Patel (Student)', 'aarav@student.apexkota.com', '+919876543214', 'en'),

    -- Apex Parent Profile
    ('a5555555-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000006', 'Suresh Patel (Parent)', 'suresh.patel@gmail.com', '+919876543215', 'hi'),

    -- Zenith Institute Admin Profile
    ('b1111111-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000007', 'Pooja Gupta (Zenith Admin)', 'admin@zenithdelhi.com', '+919876543216', 'en')
ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name,
    phone = EXCLUDED.phone;

-- 4. Create Institute Memberships
INSERT INTO public.institute_memberships (id, profile_id, institute_id, role, status)
VALUES
    -- Super Admin membership (associated to platform institute)
    ('f1111111-1111-1111-1111-111111111111', '99999999-9999-9999-9999-999999999999', '11111111-1111-1111-1111-111111111111', 'SUPER_ADMIN', 'active'),

    -- Apex Memberships
    ('fa111111-1111-1111-1111-111111111111', 'a1111111-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'INSTITUTE_ADMIN', 'active'),
    ('fa222222-1111-1111-1111-111111111111', 'a2222222-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'BRANCH_ADMIN', 'active'),
    ('fa333333-1111-1111-1111-111111111111', 'a3333333-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'TUTOR', 'active'),
    ('fa444444-1111-1111-1111-111111111111', 'a4444444-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'STUDENT', 'active'),
    ('fa555555-1111-1111-1111-111111111111', 'a5555555-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'PARENT', 'active'),

    -- Zenith Memberships
    ('fb111111-1111-1111-1111-111111111111', 'b1111111-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222', 'INSTITUTE_ADMIN', 'active')
ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    status = EXCLUDED.status;

-- 5. Create Branch Memberships
INSERT INTO public.branch_memberships (id, institute_membership_id, branch_id, status)
VALUES
    -- Assign Vikram Verma (Branch Admin) to Vigyan Nagar Campus
    ('ba111111-1111-1111-1111-111111111111', 'fa222222-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-111111111111', 'active'),

    -- Assign Dr. Anand Kumar (Tutor) to Vigyan Nagar Campus
    ('ba222222-1111-1111-1111-111111111111', 'fa333333-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-111111111111', 'active'),

    -- Assign Aarav Patel (Student) to Vigyan Nagar Campus
    ('ba333333-1111-1111-1111-111111111111', 'fa444444-1111-1111-1111-111111111111', 'aaaaaaaa-1111-1111-1111-111111111111', 'active')
ON CONFLICT (id) DO UPDATE SET
    status = EXCLUDED.status;
