CREATE DOMAIN diksha_id AS text CHECK (VALUE ~ '^[0-9a-f]{24}$');

CREATE FUNCTION new_diksha_id() RETURNS diksha_id
LANGUAGE sql VOLATILE AS $$
    SELECT lpad(to_hex(floor(extract(epoch FROM clock_timestamp()))::bigint), 8, '0')
        || right(replace(gen_random_uuid()::text, '-', ''), 16);
$$;

CREATE TABLE institutes (
    id diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    name varchar(200) NOT NULL CHECK (char_length(trim(name)) >= 2),
    legal_name varchar(300) NOT NULL DEFAULT '',
    slug text NOT NULL CONSTRAINT idx_institute_slug_unique UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'suspended', 'archived', 'pending')),
    subscription_plan text NOT NULL DEFAULT 'trial'
        CHECK (subscription_plan IN ('trial', 'basic', 'professional', 'enterprise')),
    subscription_expires_at timestamptz,
    contact jsonb NOT NULL DEFAULT '{}',
    address jsonb NOT NULL DEFAULT '{}',
    branding jsonb NOT NULL DEFAULT '{}',
    settings jsonb NOT NULL DEFAULT '{}',
    created_by diksha_id,
    updated_by diksha_id,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_institute_status ON institutes (status);
CREATE INDEX idx_institute_created_desc ON institutes (created_at DESC);

CREATE TABLE users (
    id diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    role text NOT NULL CHECK (role IN ('super_admin', 'owner', 'admin', 'teacher', 'student', 'parent')),
    full_name varchar(100) NOT NULL CHECK (char_length(trim(full_name)) >= 2),
    phone text NOT NULL DEFAULT '' CHECK (phone = '' OR phone ~ '^[6-9][0-9]{9}$'),
    email varchar(254) NOT NULL DEFAULT '' CHECK (email = lower(trim(email))),
    password_hash text,
    is_email_verified boolean NOT NULL DEFAULT false,
    is_phone_verified boolean NOT NULL DEFAULT false,
    password_reset_token text,
    password_reset_expires timestamptz,
    last_login_at timestamptz,
    status text NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'inactive', 'suspended', 'archived', 'pending')),
    profile jsonb NOT NULL DEFAULT '{}',
    parent_id diksha_id,
    created_by diksha_id,
    updated_by diksha_id,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (institute_id, id),
    FOREIGN KEY (institute_id, parent_id) REFERENCES users (institute_id, id),
    FOREIGN KEY (institute_id, created_by) REFERENCES users (institute_id, id),
    FOREIGN KEY (institute_id, updated_by) REFERENCES users (institute_id, id)
);

ALTER TABLE institutes
    ADD FOREIGN KEY (created_by) REFERENCES users (id) DEFERRABLE INITIALLY DEFERRED,
    ADD FOREIGN KEY (updated_by) REFERENCES users (id);

CREATE UNIQUE INDEX idx_user_institute_phone_unique ON users (institute_id, phone) WHERE phone <> '';
CREATE UNIQUE INDEX idx_user_institute_email_unique ON users (institute_id, email) WHERE email <> '';
ALTER TABLE users ADD COLUMN __v integer NOT NULL DEFAULT 0;
ALTER TABLE institutes ADD COLUMN __v integer NOT NULL DEFAULT 0;

CREATE INDEX idx_user_email_lookup ON users (email) WHERE email <> '';
CREATE INDEX idx_user_password_reset_token ON users (password_reset_token) WHERE password_reset_token IS NOT NULL;
CREATE INDEX idx_user_institute_role ON users (institute_id, role);
CREATE INDEX idx_user_institute_status ON users (institute_id, status);
