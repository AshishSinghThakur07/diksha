CREATE TABLE platform_events (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    event_type text NOT NULL CHECK (event_type IN ('institute.status', 'domain.requested', 'domain.checked', 'domain.removed', 'branding.updated')),
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    actor_id diksha_id REFERENCES users (id),
    detail jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(detail) = 'object'),
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX platform_events_institute_idx ON platform_events (institute_id, id DESC);
CREATE INDEX platform_events_type_idx ON platform_events (event_type, id DESC);

CREATE FUNCTION prevent_platform_event_edit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Platform audit events are append-only' USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER platform_events_append_only BEFORE UPDATE OR DELETE ON platform_events
    FOR EACH ROW EXECUTE FUNCTION prevent_platform_event_edit();

CREATE FUNCTION audit_institute_status() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO platform_events (event_type, institute_id, actor_id, detail)
    VALUES ('institute.status', NEW.id, NULLIF(current_setting('diksha.audit_actor', true), '')::diksha_id,
        jsonb_strip_nulls(jsonb_build_object('from', OLD.status, 'to', NEW.status,
            'reason', NULLIF(current_setting('diksha.audit_reason', true), ''))));
    RETURN NEW;
END;
$$;

CREATE TRIGGER institutes_audit_status AFTER UPDATE OF status ON institutes
    FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION audit_institute_status();

CREATE TABLE institute_brand_profiles (
    institute_id diksha_id PRIMARY KEY REFERENCES institutes (id),
    display_name text NOT NULL CHECK (length(display_name) BETWEEN 2 AND 100),
    accent_color text NOT NULL CHECK (accent_color ~ '^#[0-9a-f]{6}$'),
    logo_url text NOT NULL DEFAULT '',
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE institute_domains (
    institute_id diksha_id PRIMARY KEY REFERENCES institutes (id),
    hostname text NOT NULL CHECK (length(hostname) <= 237 AND hostname = lower(hostname)),
    challenge text NOT NULL,
    status text NOT NULL DEFAULT 'awaiting_dns' CHECK (status IN ('awaiting_dns', 'awaiting_routing', 'awaiting_tls', 'ready')),
    dns_verified_at timestamptz,
    last_checked_at timestamptz,
    expires_cert_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((status = 'awaiting_dns') = (dns_verified_at IS NULL)),
    CHECK ((status = 'ready') = (expires_cert_at IS NOT NULL))
);

CREATE UNIQUE INDEX institute_domains_verified_hostname ON institute_domains (hostname) WHERE dns_verified_at IS NOT NULL;
CREATE INDEX institute_domains_recheck ON institute_domains (last_checked_at) WHERE dns_verified_at IS NOT NULL;
CREATE INDEX saas_invoices_paid_at ON saas_invoices (paid_at) WHERE status = 'paid';
