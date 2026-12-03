ALTER TABLE users ADD COLUMN password_changed_at timestamptz;

CREATE TABLE auth_rate_limits (
    bucket_key text PRIMARY KEY CHECK (length(bucket_key) = 64),
    request_count integer NOT NULL CHECK (request_count >= 1),
    expires_at timestamptz NOT NULL
);
CREATE INDEX auth_rate_limits_expiry ON auth_rate_limits (expires_at);

CREATE INDEX release_announcements_schedule ON announcements (scheduled_at, id)
    WHERE status = 'scheduled' AND archived_at IS NULL;
CREATE INDEX release_announcements_expiry ON announcements (expires_at, id)
    WHERE status IN ('scheduled', 'published') AND archived_at IS NULL AND expires_at IS NOT NULL;
CREATE INDEX release_assignments_schedule ON assignments (scheduled_at, id)
    WHERE status = 'scheduled' AND deleted_at IS NULL AND archived_at IS NULL;
CREATE INDEX release_materials_schedule ON study_materials (scheduled_at, id)
    WHERE status = 'scheduled' AND archived_at IS NULL;
CREATE INDEX release_attempts_expiry ON assessment_attempts (expires_at, id) WHERE status = 'in_progress';
