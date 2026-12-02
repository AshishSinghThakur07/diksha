ALTER TABLE institutes ADD COLUMN sessions_revoked_at timestamptz;

CREATE FUNCTION revoke_sessions_on_institute_closure() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status IS DISTINCT FROM NEW.status AND NEW.status <> 'active' THEN
        NEW.sessions_revoked_at := clock_timestamp();
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER institute_session_cutoff BEFORE UPDATE OF status ON institutes
    FOR EACH ROW EXECUTE FUNCTION revoke_sessions_on_institute_closure();

ALTER TABLE platform_events DROP CONSTRAINT platform_events_event_type_check;
ALTER TABLE platform_events ADD CHECK (event_type IN (
    'institute.status', 'institute.sessions_revoked', 'institute.entitlement_updated',
    'domain.requested', 'domain.checked', 'domain.removed', 'domain.challenge_renewed',
    'branding.updated', 'platform.configuration_updated'
));

CREATE TABLE platform_configuration (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    domain_challenge_hours integer NOT NULL DEFAULT 72 CHECK (domain_challenge_hours BETWEEN 1 AND 168),
    collect_usage boolean NOT NULL DEFAULT false
);
INSERT INTO platform_configuration DEFAULT VALUES;

ALTER TABLE institute_domains ADD COLUMN challenge_expires_at timestamptz NOT NULL
    DEFAULT (now() + interval '72 hours');

CREATE TABLE institute_entitlement_overrides (
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    key text NOT NULL,
    value jsonb NOT NULL CHECK (jsonb_typeof(value) IN ('boolean', 'number', 'null')),
    PRIMARY KEY (institute_id, key)
);

ALTER TABLE institute_brand_profiles ADD COLUMN logo_file_id diksha_id,
    ADD COLUMN favicon_file_id diksha_id,
    ADD FOREIGN KEY (institute_id, logo_file_id) REFERENCES files (institute_id, id),
    ADD FOREIGN KEY (institute_id, favicon_file_id) REFERENCES files (institute_id, id);

CREATE FUNCTION prevent_brand_asset_deactivation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.status = 'active' AND NEW.status <> 'active' AND EXISTS (
        SELECT 1 FROM institute_brand_profiles WHERE institute_id = OLD.institute_id
        AND OLD.id IN (logo_file_id, favicon_file_id)
    ) THEN
        RAISE EXCEPTION 'Detach the branding asset before deactivating it' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER files_brand_asset_in_use BEFORE UPDATE OF status ON files
    FOR EACH ROW EXECUTE FUNCTION prevent_brand_asset_deactivation();

INSERT INTO plan_entitlements (plan_id, key, type, enabled)
    SELECT id, 'white_label.enabled', 'boolean', true FROM plans
    ON CONFLICT DO NOTHING;

CREATE TABLE platform_usage_daily (
    usage_date date NOT NULL,
    institute_id diksha_id NOT NULL REFERENCES institutes (id),
    feature text NOT NULL CHECK (feature IN ('classes', 'assessments', 'learning', 'fees')),
    PRIMARY KEY (usage_date, institute_id, feature)
);

CREATE INDEX platform_subscription_events_reporting ON subscription_events (created_at, type, institute_id);
CREATE INDEX platform_refunds_reporting ON gateway_captures (resolved_at, checkout_id) WHERE status = 'refunded';
