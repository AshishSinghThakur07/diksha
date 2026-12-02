CREATE TABLE "academic_sessions" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "name" text NOT NULL,
    "session_code" text NOT NULL,
    "description" text DEFAULT '',
    "start_date" timestamptz NOT NULL,
    "end_date" timestamptz NOT NULL,
    "status" text DEFAULT 'upcoming' CHECK ("status" IN ('upcoming', 'active', 'completed', 'archived')),
    "is_current" boolean DEFAULT false,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "academic_session_events" (
    "institute_id" diksha_id NOT NULL,
    "session_id" diksha_id NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('SESSION_CREATED', 'SESSION_UPDATED', 'SESSION_STATUS_CHANGED', 'SESSION_SET_CURRENT', 'SESSION_ARCHIVED')),
    "actor_id" diksha_id NOT NULL,
    "actor_role" text NOT NULL,
    "from_status" text CHECK ("from_status" IN ('upcoming', 'active', 'completed', 'archived')),
    "to_status" text CHECK ("to_status" IN ('upcoming', 'active', 'completed', 'archived')),
    "fields" jsonb DEFAULT '[]'::jsonb,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "announcements" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "content" text NOT NULL,
    "category" text NOT NULL DEFAULT 'General Notice',
    "priority" text DEFAULT 'normal' CHECK ("priority" IN ('low', 'normal', 'high', 'urgent')),
    "audience_type" text NOT NULL DEFAULT 'institute' CHECK ("audience_type" IN ('institute', 'roles', 'batches', 'academic_session', 'individual')),
    "target_roles" jsonb DEFAULT '[]'::jsonb,
    "target_batch_ids" jsonb DEFAULT '[]'::jsonb,
    "target_user_ids" jsonb DEFAULT '[]'::jsonb,
    "academic_session_id" diksha_id,
    "attachments" jsonb DEFAULT '[]'::jsonb,
    "status" text DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'published', 'expired', 'archived')),
    "is_pinned" boolean DEFAULT false,
    "pinned_at" timestamptz,
    "requires_acknowledgement" boolean DEFAULT false,
    "scheduled_at" timestamptz,
    "published_at" timestamptz,
    "expires_at" timestamptz,
    "expired_at" timestamptz,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "announcement_attachments" (
    "institute_id" diksha_id NOT NULL,
    "announcement_id" diksha_id NOT NULL,
    "uploaded_by" diksha_id NOT NULL,
    "original_name" text NOT NULL,
    "mime_type" text NOT NULL,
    "extension" text NOT NULL,
    "size_bytes" numeric NOT NULL,
    "checksum_sha256" text NOT NULL,
    "storage_provider" text DEFAULT 'mongodb' CHECK ("storage_provider" IN ('mongodb', 'cloudinary')),
    "binary_data" bytea,
    "cloudinary_public_id" text,
    "cloudinary_resource_type" text,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "announcement_events" (
    "institute_id" diksha_id NOT NULL,
    "announcement_id" diksha_id NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('CREATED', 'UPDATED', 'PUBLISHED', 'SCHEDULED', 'EXPIRED', 'ARCHIVED', 'DELETED', 'PINNED', 'UNPINNED', 'ATTACHMENT_ADDED', 'ATTACHMENT_REMOVED')),
    "actor_id" diksha_id,
    "actor_role" text DEFAULT 'system',
    "previous_status" text,
    "next_status" text,
    "changed_fields" jsonb DEFAULT '[]'::jsonb,
    "note" text DEFAULT '',
    "meta" jsonb,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "announcement_receipts" (
    "institute_id" diksha_id NOT NULL,
    "announcement_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "status" text NOT NULL DEFAULT 'viewed' CHECK ("status" IN ('viewed', 'acknowledged')),
    "read_at" timestamptz NOT NULL,
    "acknowledged_at" timestamptz,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assessments" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "chapter_numbers" jsonb DEFAULT '[]'::jsonb,
    "topics" jsonb DEFAULT '[]'::jsonb,
    "batch_ids" jsonb DEFAULT '[]'::jsonb,
    "assessment_type" text NOT NULL DEFAULT 'class_test' CHECK ("assessment_type" IN ('practice_test', 'class_test', 'unit_test', 'mock_exam', 'scheduled_exam', 'online_assessment')),
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "instructions" text DEFAULT '',
    "question_count" numeric DEFAULT 0,
    "total_marks" numeric DEFAULT 0,
    "passing_marks" numeric DEFAULT 0,
    "negative_marking_policy" text DEFAULT 'use_question_default' CHECK ("negative_marking_policy" IN ('use_question_default', 'disabled', 'custom_ratio')),
    "custom_negative_ratio" numeric DEFAULT 0.25,
    "duration_minutes" numeric NOT NULL DEFAULT 60,
    "starts_at" timestamptz,
    "ends_at" timestamptz,
    "scheduled_publish_at" timestamptz,
    "late_start_grace_minutes" numeric DEFAULT 0,
    "max_attempts" numeric DEFAULT 1,
    "shuffle_questions" boolean DEFAULT false,
    "shuffle_options" boolean DEFAULT false,
    "navigation_policy" text DEFAULT 'free' CHECK ("navigation_policy" IN ('free', 'sequential')),
    "review_policy" text DEFAULT 'allow_review_before_submit' CHECK ("review_policy" IN ('allow_review_before_submit', 'lock_reviewed')),
    "result_release_policy" text DEFAULT 'immediate' CHECK ("result_release_policy" IN ('immediate', 'after_close', 'manual')),
    "submission_policy" text DEFAULT 'strict_auto_submit' CHECK ("submission_policy" IN ('strict_auto_submit', 'grace_buffer')),
    "visibility" text DEFAULT 'batch_restricted' CHECK ("visibility" IN ('batch_restricted', 'branch_wide', 'institute_wide')),
    "blueprint" jsonb,
    "status" text DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'published', 'active', 'closed', 'archived')),
    "assessment_version" numeric DEFAULT 1,
    "parent_assessment_id" diksha_id,
    "snapshot_locked" boolean DEFAULT false,
    "attempt_count" numeric DEFAULT 0,
    "published_by" diksha_id,
    "published_at" timestamptz,
    "closed_by" diksha_id,
    "closed_at" timestamptz,
    "archived_by" diksha_id,
    "archived_at" timestamptz,
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assessment_attempts" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "assessment_id" diksha_id NOT NULL,
    "assessment_version" numeric NOT NULL DEFAULT 1,
    "student_id" diksha_id NOT NULL,
    "started_by_user_id" diksha_id NOT NULL,
    "attempt_number" numeric NOT NULL,
    "attempt_seed" text NOT NULL,
    "assessment_snapshot" jsonb NOT NULL,
    "started_at" timestamptz NOT NULL,
    "expires_at" timestamptz NOT NULL,
    "last_activity_at" timestamptz,
    "submitted_at" timestamptz,
    "auto_submitted_at" timestamptz,
    "invalidated_at" timestamptz,
    "invalidated_by" diksha_id,
    "invalidation_reason" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'in_progress' CHECK ("status" IN ('in_progress', 'submitted', 'auto_submitted', 'abandoned', 'invalidated')),
    "total_questions" numeric NOT NULL,
    "answered_count" numeric DEFAULT 0,
    "marked_for_review_count" numeric DEFAULT 0,
    "visited_count" numeric DEFAULT 0,
    "current_question_index" numeric DEFAULT 0,
    "client_start_request_id" text,
    "client_submit_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assessment_evaluations" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "assessment_id" diksha_id NOT NULL,
    "assessment_version" numeric NOT NULL DEFAULT 1,
    "attempt_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "attempt_number" numeric NOT NULL DEFAULT 1,
    "objective_marks" numeric DEFAULT 0,
    "subjective_marks" numeric DEFAULT 0,
    "total_marks" numeric DEFAULT 0,
    "maximum_marks" numeric NOT NULL,
    "negative_marks_deducted" numeric DEFAULT 0,
    "percentage" numeric DEFAULT 0,
    "passed" boolean DEFAULT false,
    "total_questions" numeric NOT NULL,
    "evaluated_questions" numeric DEFAULT 0,
    "pending_manual_count" numeric DEFAULT 0,
    "correct_count" numeric DEFAULT 0,
    "incorrect_count" numeric DEFAULT 0,
    "partial_count" numeric DEFAULT 0,
    "unanswered_count" numeric DEFAULT 0,
    "invalid_response_count" numeric DEFAULT 0,
    "evaluation_status" text NOT NULL DEFAULT 'pending' CHECK ("evaluation_status" IN ('pending', 'in_progress', 'pending_manual_review', 'evaluated', 're_evaluated', 'failed')),
    "policy_version" text NOT NULL DEFAULT 'diksha.eval.v2',
    "policy_snapshot" jsonb,
    "evaluated_by" diksha_id,
    "evaluated_by_label" text DEFAULT 'system',
    "evaluated_at" timestamptz,
    "finalized_by" diksha_id,
    "finalized_at" timestamptz,
    "re_evaluation_count" numeric DEFAULT 0,
    "last_error" text DEFAULT '',
    "evaluation_history" jsonb DEFAULT '[]'::jsonb,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assessment_questions" (
    "institute_id" diksha_id NOT NULL,
    "assessment_id" diksha_id NOT NULL,
    "assessment_version" numeric NOT NULL DEFAULT 1,
    "question_id" diksha_id NOT NULL,
    "question_version" numeric NOT NULL DEFAULT 1,
    "order" numeric NOT NULL,
    "section_title" text DEFAULT 'General',
    "marks" numeric NOT NULL,
    "negative_marks" numeric DEFAULT 0,
    "partial_marking_allowed" boolean DEFAULT false,
    "is_required" boolean DEFAULT true,
    "question_type" text NOT NULL CHECK ("question_type" IN ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'subjective', 'descriptive', 'matching', 'ordering', 'numerical', 'passage', 'image_based', 'multi_part')),
    "evaluation_method" text DEFAULT 'auto' CHECK ("evaluation_method" IN ('auto', 'manual', 'hybrid')),
    "selection_origin" text DEFAULT 'manual' CHECK ("selection_origin" IN ('manual', 'random_pool')),
    "question_snapshot" jsonb NOT NULL,
    "snapshot_answer_key" jsonb,
    "snapshot_explanation" text DEFAULT '',
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assessment_responses" (
    "institute_id" diksha_id NOT NULL,
    "attempt_id" diksha_id NOT NULL,
    "assessment_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "question_id" diksha_id NOT NULL,
    "question_version" numeric NOT NULL DEFAULT 1,
    "question_type" text NOT NULL CHECK ("question_type" IN ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'subjective', 'descriptive', 'matching', 'ordering', 'numerical', 'passage', 'image_based', 'multi_part')),
    "order" numeric NOT NULL,
    "response_format_version" text DEFAULT 'diksha.response.v2',
    "response_payload" jsonb,
    "response_status" text DEFAULT 'not_visited' CHECK ("response_status" IN ('not_visited', 'unanswered', 'answered', 'marked_for_review', 'answered_and_marked')),
    "is_answered" boolean DEFAULT false,
    "marked_for_review" boolean DEFAULT false,
    "locked_by_review" boolean DEFAULT false,
    "revision" numeric DEFAULT 1,
    "client_save_id" text DEFAULT '',
    "saved_at" timestamptz,
    "time_spent_seconds" numeric DEFAULT 0,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assignments" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "chapter_number" numeric,
    "chapter_title" text DEFAULT '',
    "topic" text DEFAULT '',
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "instructions" text DEFAULT '',
    "assignment_type" text NOT NULL DEFAULT 'homework' CHECK ("assignment_type" IN ('homework', 'classwork', 'project', 'worksheet', 'practical', 'research', 'reading_task', 'written_assignment', 'other')),
    "difficulty_level" text DEFAULT 'all' CHECK ("difficulty_level" IN ('all', 'beginner', 'intermediate', 'advanced')),
    "batch_ids" jsonb DEFAULT '[]'::jsonb,
    "student_ids" jsonb DEFAULT '[]'::jsonb,
    "reference_file_ids" jsonb DEFAULT '[]'::jsonb,
    "reference_material_ids" jsonb DEFAULT '[]'::jsonb,
    "maximum_marks" numeric NOT NULL,
    "passing_marks" numeric,
    "available_from" timestamptz,
    "due_at" timestamptz NOT NULL,
    "allow_late_submission" boolean DEFAULT false,
    "allow_resubmission" boolean DEFAULT false,
    "maximum_attempts" numeric DEFAULT 1,
    "allowed_submission_types" jsonb DEFAULT '[]'::jsonb,
    "allowed_file_types" jsonb DEFAULT '[]'::jsonb,
    "maximum_file_count" numeric DEFAULT 5,
    "maximum_text_length" numeric DEFAULT 10000,
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'published', 'closed', 'archived', 'deleted')),
    "scheduled_at" timestamptz,
    "published_at" timestamptz,
    "closed_at" timestamptz,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "deleted_at" timestamptz,
    "deleted_by" diksha_id,
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "assignment_submissions" (
    "institute_id" diksha_id NOT NULL,
    "assignment_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "submitted_by_user_id" diksha_id NOT NULL,
    "batch_id" diksha_id,
    "attempt_number" numeric NOT NULL,
    "submission_type" text NOT NULL CHECK ("submission_type" IN ('file', 'text', 'file_and_text')),
    "text_response" text DEFAULT '',
    "file_ids" jsonb DEFAULT '[]'::jsonb,
    "submitted_at" timestamptz NOT NULL DEFAULT now(),
    "is_late" boolean NOT NULL DEFAULT false,
    "status" text NOT NULL DEFAULT 'submitted' CHECK ("status" IN ('submitted', 'under_review', 'evaluated', 'resubmission_requested')),
    "evaluated_at" timestamptz,
    "evaluated_by" diksha_id,
    "marks_awarded" numeric,
    "teacher_feedback" text DEFAULT '',
    "resubmission_requested" boolean DEFAULT false,
    "resubmission_reason" text DEFAULT '',
    "previous_submission_id" diksha_id,
    "evaluation_history" jsonb DEFAULT '[]'::jsonb,
    "client_request_id" text,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "attendance_events" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "session_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "date_key" text NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('SESSION_CREATED', 'BULK_MARKED', 'RECORD_UPDATED', 'SESSION_UPDATED', 'SESSION_FINALIZED', 'SESSION_DELETED')),
    "actor_id" diksha_id NOT NULL,
    "actor_role" text NOT NULL,
    "changed_student_ids" jsonb DEFAULT '[]'::jsonb,
    "changed_count" numeric DEFAULT 0,
    "from_status" text,
    "to_status" text,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "attendance_sessions" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "academic_session_id" diksha_id,
    "timetable_entry_id" diksha_id,
    "subject_id" diksha_id,
    "teacher_id" diksha_id,
    "attendance_date" timestamptz NOT NULL,
    "date_key" text NOT NULL,
    "session_status" text DEFAULT 'draft' CHECK ("session_status" IN ('draft', 'marked', 'finalized', 'cancelled')),
    "late_counts_as_present" boolean DEFAULT true,
    "is_holiday" boolean DEFAULT false,
    "notes" text DEFAULT '',
    "records" jsonb DEFAULT '[]'::jsonb,
    "marked_by" diksha_id,
    "marked_at" timestamptz,
    "finalized_by" diksha_id,
    "finalized_at" timestamptz,
    "archived_at" timestamptz,
    "deleted_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "batches" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "name" text NOT NULL,
    "batch_code" text NOT NULL,
    "description" text DEFAULT '',
    "capacity" numeric,
    "start_date" timestamptz,
    "end_date" timestamptz,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'archived')),
    "students" jsonb DEFAULT '[]'::jsonb,
    "tutors" jsonb DEFAULT '[]'::jsonb,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "batch_analytics_snapshots" (
    "institute_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "scope_key" text NOT NULL,
    "payload" jsonb NOT NULL,
    "computed_at" timestamptz NOT NULL,
    "expires_at" timestamptz NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "branches" (
    "institute_id" diksha_id NOT NULL,
    "name" text NOT NULL,
    "code" text NOT NULL,
    "slug" text NOT NULL,
    "description" text DEFAULT '',
    "phone" text DEFAULT '',
    "email" text DEFAULT '',
    "contact_person" jsonb,
    "address" jsonb,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'suspended', 'archived')),
    "is_head_office" boolean DEFAULT false,
    "settings" jsonb,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "communities" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "academic_session_id" diksha_id,
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "guidelines" text DEFAULT 'Stay respectful, keep discussions academic and relevant to this batch, and avoid spam or sharing confidential credentials.',
    "pinned_guidelines" boolean DEFAULT true,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'locked', 'inactive', 'archived')),
    "settings" jsonb,
    "post_count" numeric DEFAULT 0,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_attachments" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "post_id" diksha_id NOT NULL,
    "uploaded_by" diksha_id NOT NULL,
    "original_name" text NOT NULL,
    "mime_type" text NOT NULL,
    "extension" text NOT NULL,
    "size_bytes" numeric NOT NULL,
    "checksum_sha256" text NOT NULL,
    "binary_data" bytea NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_comments" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "post_id" diksha_id NOT NULL,
    "author_id" diksha_id NOT NULL,
    "author_role" text NOT NULL,
    "parent_comment_id" diksha_id,
    "content" text NOT NULL,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'removed')),
    "edited_at" timestamptz,
    "reply_count" numeric DEFAULT 0,
    "removed_at" timestamptz,
    "removed_by" diksha_id,
    "removal_reason" text DEFAULT '',
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "reaction_counts" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_moderation_logs" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "target_type" text NOT NULL CHECK ("target_type" IN ('community', 'post', 'comment', 'report', 'user', 'attachment')),
    "target_id" diksha_id NOT NULL,
    "target_user_id" diksha_id,
    "action" text NOT NULL CHECK ("action" IN ('COMMUNITY_CREATED', 'SETTINGS_UPDATED', 'RULES_UPDATED', 'COMMUNITY_LOCKED', 'COMMUNITY_UNLOCKED', 'COMMUNITY_STATUS_CHANGED', 'POST_PINNED', 'POST_UNPINNED', 'POST_LOCKED', 'POST_UNLOCKED', 'POST_REMOVED', 'COMMENT_REMOVED', 'REPORT_SUBMITTED', 'REPORT_DISMISSED', 'REPORT_CONTENT_REMOVED', 'USER_WARNED', 'ATTACHMENT_REMOVED')),
    "reason" text DEFAULT '',
    "moderator_id" diksha_id NOT NULL,
    "moderator_role" text NOT NULL,
    "meta" jsonb,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_posts" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "author_id" diksha_id NOT NULL,
    "author_role" text NOT NULL,
    "title" text DEFAULT '',
    "content" text NOT NULL,
    "post_type" text NOT NULL DEFAULT 'General Discussion',
    "attachments" jsonb DEFAULT '[]'::jsonb,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'removed', 'archived')),
    "is_pinned" boolean DEFAULT false,
    "pinned_at" timestamptz,
    "pinned_by" diksha_id,
    "is_locked" boolean DEFAULT false,
    "locked_at" timestamptz,
    "locked_by" diksha_id,
    "edited_at" timestamptz,
    "edit_history" jsonb DEFAULT '[]'::jsonb,
    "comment_count" numeric DEFAULT 0,
    "reaction_counts" jsonb,
    "removed_at" timestamptz,
    "removed_by" diksha_id,
    "removal_reason" text DEFAULT '',
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_reactions" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "target_type" text NOT NULL CHECK ("target_type" IN ('post', 'comment')),
    "target_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "reaction_type" text NOT NULL CHECK ("reaction_type" IN ('like', 'helpful', 'celebrate')),
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "community_reports" (
    "institute_id" diksha_id NOT NULL,
    "community_id" diksha_id NOT NULL,
    "batch_id" diksha_id NOT NULL,
    "target_type" text NOT NULL CHECK ("target_type" IN ('post', 'comment')),
    "target_id" diksha_id NOT NULL,
    "target_author_id" diksha_id NOT NULL,
    "target_snippet" text DEFAULT '',
    "reporter_id" diksha_id NOT NULL,
    "reason" text NOT NULL CHECK ("reason" IN ('spam', 'harassment', 'inappropriate_content', 'misleading_information', 'academic_misconduct', 'other')),
    "description" text DEFAULT '',
    "status" text DEFAULT 'pending' CHECK ("status" IN ('pending', 'dismissed', 'content_removed', 'author_warned')),
    "reviewed_by" diksha_id,
    "reviewed_at" timestamptz,
    "resolution_note" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "counters" (
    "institute_id" diksha_id NOT NULL,
    "key" text NOT NULL,
    "seq" numeric DEFAULT 0,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "courses" (
    "institute_id" diksha_id NOT NULL,
    "name" text NOT NULL,
    "course_code" text NOT NULL,
    "description" text DEFAULT '',
    "level" text CHECK ("level" IN ('beginner', 'intermediate', 'advanced', 'foundation', 'other')),
    "duration" text DEFAULT '',
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "course_subjects" (
    "institute_id" diksha_id NOT NULL,
    "course_id" diksha_id NOT NULL,
    "subject_id" diksha_id NOT NULL,
    "order" numeric NOT NULL,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "metadata" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "fee_adjustments" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "student_fee_id" diksha_id NOT NULL,
    "installment_id" diksha_id,
    "student_id" diksha_id NOT NULL,
    "adjustment_type" text NOT NULL CHECK ("adjustment_type" IN ('concession_fixed', 'concession_percentage', 'scholarship', 'discount', 'special_adjustment', 'late_fee', 'late_fee_waiver')),
    "percentage" numeric,
    "amount_minor" numeric NOT NULL,
    "reason" text NOT NULL,
    "approval_status" text NOT NULL DEFAULT 'pending' CHECK ("approval_status" IN ('pending', 'approved', 'rejected', 'applied')),
    "idempotency_key" text,
    "before_snapshot" jsonb,
    "after_snapshot" jsonb,
    "requested_by" diksha_id NOT NULL,
    "approved_by" diksha_id,
    "approved_at" timestamptz,
    "rejected_by" diksha_id,
    "rejected_at" timestamptz,
    "rejection_reason" text DEFAULT '',
    "created_by" diksha_id NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "fee_installments" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "student_fee_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "installment_number" numeric NOT NULL,
    "label" text DEFAULT 'Installment',
    "amount_minor" numeric NOT NULL DEFAULT 0,
    "penalty_minor" numeric NOT NULL DEFAULT 0,
    "waived_penalty_minor" numeric NOT NULL DEFAULT 0,
    "paid_amount_minor" numeric NOT NULL DEFAULT 0,
    "outstanding_amount_minor" numeric NOT NULL DEFAULT 0,
    "due_date" timestamptz NOT NULL,
    "grace_ends_at" timestamptz,
    "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'partially_paid', 'paid', 'overdue', 'waived', 'cancelled')),
    "late_fee_rule_key" text,
    "late_fee_evaluated_at" timestamptz,
    "archived_at" timestamptz,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "fee_structures" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id NOT NULL,
    "name" text NOT NULL,
    "structure_code" text NOT NULL,
    "description" text DEFAULT '',
    "applicable_course_ids" jsonb DEFAULT '[]'::jsonb,
    "applicable_batch_ids" jsonb DEFAULT '[]'::jsonb,
    "frequency" text NOT NULL DEFAULT 'one_time' CHECK ("frequency" IN ('one_time', 'recurring')),
    "recurrence_interval" text CHECK ("recurrence_interval" IN ('monthly', 'quarterly', 'half_yearly', 'annual')),
    "currency" text NOT NULL DEFAULT 'INR',
    "components" jsonb DEFAULT '[]'::jsonb,
    "total_amount_minor" numeric NOT NULL,
    "mandatory_amount_minor" numeric NOT NULL,
    "default_due_date" timestamptz,
    "installment_config" jsonb,
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'active', 'inactive', 'archived')),
    "version" numeric DEFAULT 1,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "files" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "uploaded_by" diksha_id NOT NULL,
    "original_name" text NOT NULL,
    "stored_name" text NOT NULL,
    "extension" text NOT NULL,
    "mime_type" text NOT NULL,
    "size_bytes" numeric NOT NULL,
    "checksum_sha256" text,
    "category" text NOT NULL CHECK ("category" IN ('study_material', 'assignment', 'question_bank', 'announcement', 'community', 'profile_avatar', 'institute_branding', 'general_document')),
    "storage_provider" text NOT NULL DEFAULT 'cloudinary' CHECK ("storage_provider" IN ('cloudinary', 'mongodb')),
    "folder" text DEFAULT '',
    "public_id" text NOT NULL,
    "resource_type" text NOT NULL DEFAULT 'raw' CHECK ("resource_type" IN ('image', 'raw', 'video', 'auto')),
    "delivery_type" text NOT NULL DEFAULT 'authenticated' CHECK ("delivery_type" IN ('authenticated', 'upload', 'private_db')),
    "format" text DEFAULT '',
    "version" text,
    "secure_url" text,
    "binary_data" bytea,
    "resource_type_ref" text NOT NULL DEFAULT 'None' CHECK ("resource_type_ref" IN ('Announcement', 'CommunityPost', 'Batch', 'User', 'Tutor', 'Parent', 'Institute', 'StudyMaterial', 'Assignment', 'AssignmentSubmission', 'Question', 'None')),
    "resource_id" diksha_id,
    "owner_type" text NOT NULL DEFAULT 'user' CHECK ("owner_type" IN ('institute', 'branch', 'user', 'tutor', 'parent', 'student')),
    "owner_id" diksha_id,
    "access_level" text NOT NULL DEFAULT 'restricted' CHECK ("access_level" IN ('private', 'restricted', 'institute', 'public_branding')),
    "description" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('pending', 'active', 'soft_deleted', 'delete_failed', 'deleted')),
    "quota_reserved_bytes" numeric DEFAULT 0,
    "quota_counted" boolean DEFAULT false,
    "client_request_id" text,
    "upload_ticket_expires_at" timestamptz,
    "deleted_at" timestamptz,
    "deleted_by" diksha_id,
    "restore_expires_at" timestamptz,
    "purge_attempt_count" numeric DEFAULT 0,
    "purge_error" text,
    "replaced_by_file_id" diksha_id,
    "replaces_file_id" diksha_id,
    "metadata" jsonb,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "memberships" (
    "user_id" diksha_id NOT NULL,
    "institute_id" diksha_id NOT NULL,
    "role" text NOT NULL CHECK ("role" IN ('SUPER_ADMIN', 'INSTITUTE_ADMIN', 'BRANCH_ADMIN', 'TUTOR', 'STUDENT', 'PARENT')),
    "branch_ids" jsonb DEFAULT '[]'::jsonb,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive', 'pending', 'suspended')),
    "invited_at" timestamptz,
    "joined_at" timestamptz,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "notifications" (
    "institute_id" diksha_id NOT NULL,
    "recipient_user_id" diksha_id NOT NULL,
    "sender_user_id" diksha_id,
    "category" text NOT NULL DEFAULT 'system' CHECK ("category" IN ('announcement', 'assignment', 'assessment', 'study_material', 'attendance', 'system')),
    "title" text NOT NULL,
    "message" text NOT NULL,
    "priority" text DEFAULT 'normal' CHECK ("priority" IN ('low', 'normal', 'urgent')),
    "link" text,
    "metadata" jsonb,
    "channels" jsonb DEFAULT '[]'::jsonb,
    "read" boolean DEFAULT false,
    "read_at" timestamptz,
    "archived" boolean DEFAULT false,
    "archived_at" timestamptz,
    "expires_at" timestamptz,
    "client_request_id" text,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "notification_preferences" (
    "institute_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "channels" jsonb,
    "categories" jsonb,
    "quiet_hours" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "parents" (
    "institute_id" diksha_id NOT NULL,
    "first_name" text NOT NULL,
    "middle_name" text DEFAULT '',
    "last_name" text DEFAULT '',
    "email" text DEFAULT '',
    "phone" text DEFAULT '',
    "alternate_phone" text DEFAULT '',
    "preferred_language" text DEFAULT 'en' CHECK ("preferred_language" IN ('en', 'hi')),
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "linked_user_id" diksha_id,
    "linked_at" timestamptz,
    "linked_by" diksha_id,
    "search_terms" jsonb DEFAULT '[]'::jsonb,
    "dedupe_key" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "parent_events" (
    "institute_id" diksha_id NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('PARENT_CREATED', 'PARENT_UPDATED', 'PARENT_ARCHIVED', 'PARENT_ACCOUNT_LINKED', 'PARENT_ACCOUNT_UNLINKED', 'GUARDIAN_LINKED', 'GUARDIAN_RELATIONSHIP_UPDATED', 'GUARDIAN_UNLINKED', 'PRIMARY_GUARDIAN_CHANGED')),
    "parent_id" diksha_id,
    "student_id" diksha_id,
    "relationship_id" diksha_id,
    "actor_id" diksha_id NOT NULL,
    "actor_role" text NOT NULL,
    "relationship_type" text CHECK ("relationship_type" IN ('MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'OTHER_GUARDIAN')),
    "fields" jsonb DEFAULT '[]'::jsonb,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payments" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "student_id" diksha_id NOT NULL,
    "student_fee_id" diksha_id NOT NULL,
    "academic_session_id" diksha_id,
    "batch_id" diksha_id,
    "receipt_number" text NOT NULL,
    "receipt_period_key" text NOT NULL,
    "amount_minor" numeric NOT NULL,
    "refunded_amount_minor" numeric DEFAULT 0,
    "currency" text NOT NULL DEFAULT 'INR',
    "payment_method" text NOT NULL CHECK ("payment_method" IN ('cash', 'upi', 'bank_transfer', 'cheque', 'card', 'other')),
    "received_at" timestamptz NOT NULL,
    "recorded_at" timestamptz NOT NULL,
    "reference_number" text DEFAULT '',
    "remarks" text DEFAULT '',
    "internal_notes" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'pending_verification' CHECK ("status" IN ('recorded', 'pending_verification', 'confirmed', 'rejected', 'reversed', 'partially_refunded', 'refunded')),
    "collected_by" diksha_id NOT NULL,
    "verified_by" diksha_id,
    "verified_at" timestamptz,
    "rejected_by" diksha_id,
    "rejected_at" timestamptz,
    "rejection_reason" text DEFAULT '',
    "reversed_by" diksha_id,
    "reversed_at" timestamptz,
    "reversal_reason" text DEFAULT '',
    "replaces_payment_id" diksha_id,
    "reprint_count" numeric DEFAULT 0,
    "last_reprinted_at" timestamptz,
    "idempotency_key" text,
    "archived_at" timestamptz,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payment_allocations" (
    "institute_id" diksha_id NOT NULL,
    "payment_id" diksha_id NOT NULL,
    "student_fee_id" diksha_id NOT NULL,
    "installment_id" diksha_id NOT NULL,
    "amount_minor" numeric NOT NULL,
    "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'applied', 'reversed', 'cancelled')),
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payment_audit_logs" (
    "institute_id" diksha_id NOT NULL,
    "payment_id" diksha_id NOT NULL,
    "actor_id" diksha_id NOT NULL,
    "action" text NOT NULL CHECK ("action" IN ('PAYMENT_RECORDED', 'PAYMENT_CONFIRMED', 'PAYMENT_REJECTED', 'PAYMENT_REVERSED', 'CORRECTION_REQUESTED', 'CORRECTION_APPROVED', 'CORRECTION_REJECTED', 'REFUND_REQUESTED', 'REFUND_APPROVED', 'REFUND_REJECTED', 'REFUND_PROCESSED', 'RECEIPT_REPRINTED')),
    "before_snapshot" jsonb,
    "after_snapshot" jsonb,
    "reason" text DEFAULT '',
    "occurred_at" timestamptz NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payment_corrections" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "payment_id" diksha_id NOT NULL,
    "reason" text NOT NULL,
    "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'approved', 'rejected')),
    "before_snapshot" jsonb NOT NULL,
    "after_snapshot" jsonb,
    "requested_by" diksha_id NOT NULL,
    "approved_by" diksha_id,
    "approved_at" timestamptz,
    "rejected_by" diksha_id,
    "rejected_at" timestamptz,
    "rejection_reason" text DEFAULT '',
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "requested_changes" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payment_receipt_counters" (
    "institute_id" diksha_id NOT NULL,
    "period_key" text NOT NULL,
    "seq" numeric NOT NULL DEFAULT 0,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "payment_refunds" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "payment_id" diksha_id NOT NULL,
    "student_fee_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "amount_minor" numeric NOT NULL,
    "refund_method" text NOT NULL DEFAULT 'bank_transfer' CHECK ("refund_method" IN ('cash', 'upi', 'bank_transfer', 'cheque', 'adjustment')),
    "reason" text NOT NULL,
    "status" text NOT NULL DEFAULT 'requested' CHECK ("status" IN ('requested', 'approved', 'rejected', 'processed')),
    "requested_by" diksha_id NOT NULL,
    "approved_by" diksha_id,
    "approved_at" timestamptz,
    "rejected_by" diksha_id,
    "rejected_at" timestamptz,
    "rejection_reason" text DEFAULT '',
    "processed_by" diksha_id,
    "processed_at" timestamptz,
    "refund_reference" text DEFAULT '',
    "refunded_at" timestamptz,
    "manual_record_notice" text DEFAULT 'Manually recorded refund entry; does not prove automated bank/gateway transfer.',
    "reversed_allocations" jsonb DEFAULT '[]'::jsonb,
    "idempotency_key" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "plans" (
    "name" text NOT NULL,
    "code" text NOT NULL,
    "description" text DEFAULT '',
    "status" text DEFAULT 'inactive' CHECK ("status" IN ('active', 'inactive', 'archived')),
    "billing_interval" text DEFAULT 'monthly' CHECK ("billing_interval" IN ('monthly', 'yearly')),
    "price_minor" numeric,
    "currency" text NOT NULL,
    "trial_days" numeric DEFAULT 0,
    "sort_order" numeric DEFAULT 100,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0
);

CREATE TABLE "plan_entitlements" (
    unlimited boolean NOT NULL DEFAULT false CHECK (NOT unlimited OR ("type" = 'number' AND "limit" IS NULL)),
    "plan_id" diksha_id NOT NULL,
    "key" text NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('boolean', 'number')),
    "enabled" boolean,
    "limit" numeric,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0
);

CREATE TABLE "push_subscriptions" (
    "institute_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "endpoint" text NOT NULL,
    "user_agent" text DEFAULT '',
    "last_used_at" timestamptz DEFAULT now(),
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "keys" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "questions" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "chapter_number" numeric,
    "chapter_title" text DEFAULT '',
    "topic" text DEFAULT '',
    "learning_outcome" text DEFAULT '',
    "question_type" text NOT NULL CHECK ("question_type" IN ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'subjective', 'descriptive', 'matching', 'ordering', 'numerical', 'passage', 'image_based', 'multi_part')),
    "evaluation_method" text DEFAULT 'auto' CHECK ("evaluation_method" IN ('auto', 'manual', 'hybrid')),
    "question_text" text NOT NULL,
    "options" jsonb DEFAULT '[]'::jsonb,
    "type_config" jsonb,
    "answer_key" jsonb,
    "explanation" text DEFAULT '',
    "difficulty" text NOT NULL DEFAULT 'medium' CHECK ("difficulty" IN ('easy', 'medium', 'hard')),
    "marks" numeric NOT NULL,
    "negative_marks" numeric DEFAULT 0,
    "partial_marking_allowed" boolean DEFAULT false,
    "tags" jsonb DEFAULT '[]'::jsonb,
    "attachment_file_ids" jsonb DEFAULT '[]'::jsonb,
    "duplicate_signature" text DEFAULT '',
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'published', 'archived')),
    "version" numeric NOT NULL DEFAULT 1,
    "usage_count" numeric DEFAULT 0,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "question_banks" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "name" text NOT NULL,
    "description" text DEFAULT '',
    "owner_id" diksha_id NOT NULL,
    "visibility" text NOT NULL DEFAULT 'department' CHECK ("visibility" IN ('private', 'department', 'institute')),
    "question_count" numeric DEFAULT 0,
    "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "client_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "question_bank_items" (
    "institute_id" diksha_id NOT NULL,
    "question_bank_id" diksha_id NOT NULL,
    "question_id" diksha_id NOT NULL,
    "order" numeric DEFAULT 1,
    "added_by" diksha_id NOT NULL,
    "added_at" timestamptz NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "question_evaluations" (
    "institute_id" diksha_id NOT NULL,
    "evaluation_id" diksha_id NOT NULL,
    "attempt_id" diksha_id NOT NULL,
    "assessment_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "question_id" diksha_id NOT NULL,
    "question_version" numeric NOT NULL DEFAULT 1,
    "response_id" diksha_id,
    "order" numeric NOT NULL,
    "question_type" text NOT NULL CHECK ("question_type" IN ('single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'subjective', 'descriptive', 'matching', 'ordering', 'numerical', 'passage', 'image_based', 'multi_part')),
    "evaluation_type" text NOT NULL DEFAULT 'auto' CHECK ("evaluation_type" IN ('auto', 'manual', 'hybrid')),
    "status" text NOT NULL DEFAULT 'unanswered' CHECK ("status" IN ('correct', 'incorrect', 'partial', 'unanswered', 'pending_manual_review', 'manual_draft', 'evaluated', 're_evaluated', 'invalid_response', 'error')),
    "awarded_marks" numeric DEFAULT 0,
    "maximum_marks" numeric NOT NULL,
    "max_negative_deduction" numeric DEFAULT 0,
    "negative_marks_applied" numeric DEFAULT 0,
    "requires_manual_review" boolean DEFAULT false,
    "is_correct" boolean DEFAULT false,
    "feedback" text DEFAULT '',
    "evaluation_note" text DEFAULT '',
    "evaluator_id" diksha_id,
    "evaluated_at" timestamptz,
    "sub_breakdown" jsonb,
    "revision_history" jsonb DEFAULT '[]'::jsonb,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "question_versions" (
    "institute_id" diksha_id NOT NULL,
    "question_id" diksha_id NOT NULL,
    "version" numeric NOT NULL,
    "change_type" text NOT NULL CHECK ("change_type" IN ('created', 'updated', 'restored', 'archived')),
    "change_note" text DEFAULT '',
    "changed_by" diksha_id NOT NULL,
    "snapshot" jsonb NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "quizzes" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "chapter_numbers" jsonb DEFAULT '[]'::jsonb,
    "topics" jsonb DEFAULT '[]'::jsonb,
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "instructions" text DEFAULT '',
    "quiz_type" text NOT NULL DEFAULT 'practice' CHECK ("quiz_type" IN ('practice', 'topic_revision', 'chapter', 'batch', 'timed', 'untimed', 'teacher_assigned', 'self_practice')),
    "is_self_practice" boolean DEFAULT false,
    "owner_student_id" diksha_id,
    "visibility" text DEFAULT 'batch_restricted' CHECK ("visibility" IN ('batch_restricted', 'branch_wide', 'institute_wide', 'self_only')),
    "batch_ids" jsonb DEFAULT '[]'::jsonb,
    "questions" jsonb DEFAULT '[]'::jsonb,
    "question_count" numeric DEFAULT 0,
    "total_marks" numeric DEFAULT 0,
    "passing_marks" numeric DEFAULT 0,
    "duration_minutes" numeric,
    "attempt_limit" numeric DEFAULT 0,
    "randomize_questions" boolean DEFAULT false,
    "randomize_options" boolean DEFAULT true,
    "scoring_policy" text DEFAULT 'no_negative' CHECK ("scoring_policy" IN ('standard', 'no_negative', 'custom_ratio')),
    "custom_negative_ratio" numeric DEFAULT 0.25,
    "partial_marking_enabled" boolean DEFAULT true,
    "starts_at" timestamptz,
    "ends_at" timestamptz,
    "scheduled_publish_at" timestamptz,
    "published_at" timestamptz,
    "closed_at" timestamptz,
    "archived_at" timestamptz,
    "result_visibility" text DEFAULT 'immediate_with_explanations' CHECK ("result_visibility" IN ('immediate_with_explanations', 'immediate_score_only', 'after_submit', 'after_close', 'hidden')),
    "show_explanations" boolean DEFAULT true,
    "allow_review" boolean DEFAULT true,
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'published', 'active', 'closed', 'archived')),
    "quiz_version" numeric DEFAULT 1,
    "attempt_count" numeric DEFAULT 0,
    "snapshot_locked" boolean DEFAULT false,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "quiz_attempts" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "quiz_id" diksha_id NOT NULL,
    "quiz_version" numeric NOT NULL DEFAULT 1,
    "student_id" diksha_id NOT NULL,
    "started_by_user_id" diksha_id NOT NULL,
    "attempt_number" numeric NOT NULL,
    "attempt_seed" text NOT NULL,
    "is_self_practice" boolean DEFAULT false,
    "responses" jsonb DEFAULT '[]'::jsonb,
    "started_at" timestamptz NOT NULL,
    "expires_at" timestamptz,
    "submitted_at" timestamptz,
    "last_activity_at" timestamptz,
    "status" text NOT NULL DEFAULT 'in_progress' CHECK ("status" IN ('in_progress', 'submitted', 'auto_submitted', 'abandoned')),
    "total_questions" numeric NOT NULL,
    "answered_count" numeric DEFAULT 0,
    "marked_for_review_count" numeric DEFAULT 0,
    "score_summary" jsonb,
    "question_breakdown" jsonb DEFAULT '[]'::jsonb,
    "evaluated_at" timestamptz,
    "client_start_request_id" text,
    "client_submit_request_id" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    "quiz_snapshot" jsonb,
    UNIQUE (institute_id, id)
);

CREATE TABLE "results" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "batch_id" diksha_id,
    "subject_id" diksha_id,
    "student_id" diksha_id NOT NULL,
    "source_type" text NOT NULL CHECK ("source_type" IN ('assessment', 'quiz', 'consolidated_term')),
    "source_key" text NOT NULL,
    "title" text NOT NULL,
    "assessment_id" diksha_id,
    "quiz_id" diksha_id,
    "evaluation_id" diksha_id,
    "attempt_id" diksha_id,
    "term_code" text DEFAULT '',
    "subject_breakdowns" jsonb DEFAULT '[]'::jsonb,
    "obtained_marks" numeric DEFAULT 0,
    "maximum_marks" numeric NOT NULL,
    "negative_marks_deducted" numeric DEFAULT 0,
    "percentage" numeric DEFAULT 0,
    "passed" boolean DEFAULT false,
    "grade" text DEFAULT '',
    "grade_point" numeric DEFAULT 0,
    "rank" numeric,
    "cohort_size" numeric DEFAULT 0,
    "is_provisional" boolean DEFAULT false,
    "completion_state" text NOT NULL DEFAULT 'complete' CHECK ("completion_state" IN ('complete', 'pending_evaluation', 'incomplete_missing')),
    "missing_evaluation_count" numeric DEFAULT 0,
    "teacher_feedback" text DEFAULT '',
    "policy_snapshot" jsonb,
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'pending_review', 'finalized', 'published', 'corrected', 'archived')),
    "current_version" numeric DEFAULT 1,
    "correction_count" numeric DEFAULT 0,
    "finalized_at" timestamptz,
    "finalized_by" diksha_id,
    "published_at" timestamptz,
    "published_by" diksha_id,
    "unpublished_at" timestamptz,
    "unpublished_by" diksha_id,
    "last_corrected_at" timestamptz,
    "last_corrected_by" diksha_id,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "result_audit_histories" (
    "institute_id" diksha_id NOT NULL,
    "result_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "version" numeric NOT NULL,
    "action" text NOT NULL CHECK ("action" IN ('generated', 'recalculated', 'submitted_for_review', 'returned_to_draft', 'finalized', 'published', 'unpublished', 'corrected', 'archived', 'exported')),
    "previous_status" text,
    "next_status" text NOT NULL,
    "previous_metrics" jsonb,
    "next_metrics" jsonb,
    "reason" text DEFAULT '',
    "actor_id" diksha_id,
    "actor_role" text DEFAULT 'system',
    "actor_name" text DEFAULT 'system',
    "occurred_at" timestamptz NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "storage_quotas" (
    "institute_id" diksha_id NOT NULL,
    "quota_bytes" numeric NOT NULL DEFAULT 104857600,
    "used_bytes" numeric NOT NULL DEFAULT 0,
    "soft_deleted_bytes" numeric NOT NULL DEFAULT 0,
    "active_file_count" numeric NOT NULL DEFAULT 0,
    "soft_deleted_file_count" numeric NOT NULL DEFAULT 0,
    "category_bytes" jsonb,
    "last_reconciled_at" timestamptz,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "students" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "admission_number" text NOT NULL,
    "first_name" text NOT NULL,
    "middle_name" text DEFAULT '',
    "last_name" text DEFAULT '',
    "date_of_birth" timestamptz,
    "gender" text CHECK ("gender" IN ('male', 'female', 'other')),
    "email" text DEFAULT '',
    "phone" text DEFAULT '',
    "address" jsonb,
    "grade" text DEFAULT '',
    "school_name" text DEFAULT '',
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive', 'suspended', 'completed', 'withdrawn')),
    "admission_date" timestamptz NOT NULL,
    "enrollments" jsonb DEFAULT '[]'::jsonb,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "search_terms" jsonb DEFAULT '[]'::jsonb,
    "dedupe_key" text,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "student_analytics_snapshots" (
    "institute_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "scope_key" text NOT NULL,
    "payload" jsonb NOT NULL,
    "computed_at" timestamptz NOT NULL,
    "expires_at" timestamptz NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "student_events" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "type" text NOT NULL CHECK ("type" IN ('STUDENT_CREATED', 'STUDENT_UPDATED', 'STUDENT_STATUS_CHANGED', 'STUDENT_ARCHIVED')),
    "actor_id" diksha_id NOT NULL,
    "actor_role" text NOT NULL,
    "from_status" text CHECK ("from_status" IN ('active', 'inactive', 'suspended', 'completed', 'withdrawn')),
    "to_status" text CHECK ("to_status" IN ('active', 'inactive', 'suspended', 'completed', 'withdrawn')),
    "fields" jsonb DEFAULT '[]'::jsonb,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "student_fees" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "student_id" diksha_id NOT NULL,
    "academic_session_id" diksha_id NOT NULL,
    "batch_id" diksha_id,
    "fee_structure_id" diksha_id NOT NULL,
    "fee_snapshot" jsonb NOT NULL,
    "currency" text NOT NULL DEFAULT 'INR',
    "original_amount_minor" numeric NOT NULL DEFAULT 0,
    "concession_amount_minor" numeric NOT NULL DEFAULT 0,
    "penalty_amount_minor" numeric NOT NULL DEFAULT 0,
    "waived_penalty_minor" numeric NOT NULL DEFAULT 0,
    "payable_amount_minor" numeric NOT NULL DEFAULT 0,
    "paid_amount_minor" numeric NOT NULL DEFAULT 0,
    "outstanding_amount_minor" numeric NOT NULL DEFAULT 0,
    "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'partially_paid', 'paid', 'overdue', 'waived', 'cancelled', 'archived')),
    "notes" text DEFAULT '',
    "assigned_by" diksha_id NOT NULL,
    "assigned_at" timestamptz NOT NULL,
    "cancelled_at" timestamptz,
    "cancelled_by" diksha_id,
    "cancellation_reason" text DEFAULT '',
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "student_guardians" (
    "institute_id" diksha_id NOT NULL,
    "student_id" diksha_id NOT NULL,
    "parent_id" diksha_id NOT NULL,
    "relationship_type" text NOT NULL CHECK ("relationship_type" IN ('MOTHER', 'FATHER', 'LEGAL_GUARDIAN', 'OTHER_GUARDIAN')),
    "is_primary" boolean DEFAULT false,
    "is_emergency_contact" boolean DEFAULT false,
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'unlinked')),
    "unlinked_at" timestamptz,
    "unlinked_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "study_materials" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "academic_session_id" diksha_id,
    "course_id" diksha_id,
    "subject_id" diksha_id,
    "chapter_number" numeric,
    "chapter_title" text DEFAULT '',
    "topic" text DEFAULT '',
    "category" text NOT NULL DEFAULT 'Class Notes',
    "title" text NOT NULL,
    "description" text DEFAULT '',
    "material_type" text NOT NULL DEFAULT 'file' CHECK ("material_type" IN ('file', 'external_link', 'video_link')),
    "file_id" diksha_id,
    "external_url" text,
    "audience_type" text NOT NULL DEFAULT 'institute' CHECK ("audience_type" IN ('institute', 'academic_session', 'course', 'subject', 'batches', 'students')),
    "batch_ids" jsonb DEFAULT '[]'::jsonb,
    "student_ids" jsonb DEFAULT '[]'::jsonb,
    "parent_visible" boolean DEFAULT false,
    "tags" jsonb DEFAULT '[]'::jsonb,
    "language" text DEFAULT 'en' CHECK ("language" IN ('en', 'hi', 'other')),
    "difficulty_level" text DEFAULT 'all' CHECK ("difficulty_level" IN ('all', 'beginner', 'intermediate', 'advanced')),
    "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'scheduled', 'published', 'archived', 'deleted')),
    "scheduled_at" timestamptz,
    "published_at" timestamptz,
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "deleted_at" timestamptz,
    "deleted_by" diksha_id,
    "client_request_id" text,
    "metadata" jsonb,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "study_material_access_logs" (
    "institute_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "material_id" diksha_id NOT NULL,
    "last_accessed_at" timestamptz NOT NULL DEFAULT now(),
    "access_count" numeric NOT NULL DEFAULT 1,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "study_material_bookmarks" (
    "institute_id" diksha_id NOT NULL,
    "user_id" diksha_id NOT NULL,
    "material_id" diksha_id NOT NULL,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "subjects" (
    "institute_id" diksha_id NOT NULL,
    "name" text NOT NULL,
    "subject_code" text NOT NULL,
    "description" text DEFAULT '',
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "subscriptions" (
    "institute_id" diksha_id NOT NULL,
    "plan_id" diksha_id NOT NULL,
    "status" text NOT NULL CHECK ("status" IN ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired')),
    "started_at" timestamptz NOT NULL,
    "trial_start" timestamptz,
    "trial_end" timestamptz,
    "current_period_start" timestamptz,
    "current_period_end" timestamptz,
    "cancel_at_period_end" boolean DEFAULT false,
    "cancelled_at" timestamptz,
    "paused_at" timestamptz,
    "past_due_since" timestamptz,
    "ended_at" timestamptz,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "subscription_events" (
    "institute_id" diksha_id NOT NULL,
    "subscription_id" diksha_id,
    "type" text NOT NULL CHECK ("type" IN ('TRIAL_STARTED', 'SUBSCRIPTION_ACTIVATED', 'SUBSCRIPTION_RENEWED', 'SUBSCRIPTION_PAUSED', 'SUBSCRIPTION_PAST_DUE', 'PLAN_CHANGE_REQUESTED', 'PLAN_CHANGED', 'CANCELLATION_REQUESTED', 'CANCELLATION_REVOKED', 'SUBSCRIPTION_CANCELLED', 'SUBSCRIPTION_EXPIRED')),
    "from_status" text CHECK ("from_status" IN ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired')),
    "to_status" text CHECK ("to_status" IN ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired')),
    "from_plan_id" diksha_id,
    "to_plan_id" diksha_id,
    "actor_type" text NOT NULL CHECK ("actor_type" IN ('user', 'system')),
    "actor_id" diksha_id,
    "actor_role" text,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "timetables" (
    "institute_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "academic_session_id" diksha_id,
    "batch_id" diksha_id NOT NULL,
    "subject_id" diksha_id,
    "teacher_id" diksha_id,
    "entry_type" text DEFAULT 'class' CHECK ("entry_type" IN ('class', 'break', 'special')),
    "title" text DEFAULT '',
    "room" text DEFAULT '',
    "day_of_week" text NOT NULL CHECK ("day_of_week" IN ('MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY')),
    "start_time" text NOT NULL,
    "end_time" text NOT NULL,
    "start_minutes" numeric NOT NULL,
    "end_minutes" numeric NOT NULL,
    "description" text DEFAULT '',
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive')),
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "tutors" (
    "institute_id" diksha_id NOT NULL,
    "tutor_code" text NOT NULL,
    "first_name" text NOT NULL,
    "middle_name" text DEFAULT '',
    "last_name" text DEFAULT '',
    "email" text DEFAULT '',
    "phone" text DEFAULT '',
    "alternate_phone" text DEFAULT '',
    "date_of_birth" timestamptz,
    "qualification_summary" text DEFAULT '',
    "experience_years" numeric,
    "specialization" text DEFAULT '',
    "bio" text DEFAULT '',
    "expertise_subjects" jsonb DEFAULT '[]'::jsonb,
    "employment_type" text CHECK ("employment_type" IN ('full_time', 'part_time', 'contract', 'visiting')),
    "joining_date" timestamptz,
    "employment_end_date" timestamptz,
    "internal_notes" text DEFAULT '',
    "status" text DEFAULT 'active' CHECK ("status" IN ('active', 'inactive', 'suspended', 'archived')),
    "archived_at" timestamptz,
    "archived_by" diksha_id,
    "linked_user_id" diksha_id,
    "linked_at" timestamptz,
    "linked_by" diksha_id,
    "search_terms" jsonb DEFAULT '[]'::jsonb,
    "created_by" diksha_id,
    "updated_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "tutor_branch_assignments" (
    "institute_id" diksha_id NOT NULL,
    "tutor_id" diksha_id NOT NULL,
    "branch_id" diksha_id NOT NULL,
    "assigned_at" timestamptz NOT NULL,
    "assigned_by" diksha_id,
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "updated_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

CREATE TABLE "tutor_events" (
    "institute_id" diksha_id NOT NULL,
    "tutor_id" diksha_id NOT NULL,
    "branch_id" diksha_id,
    "type" text NOT NULL CHECK ("type" IN ('TUTOR_CREATED', 'TUTOR_UPDATED', 'TUTOR_STATUS_CHANGED', 'TUTOR_ARCHIVED', 'TUTOR_BRANCH_ASSIGNED', 'TUTOR_BRANCH_REMOVED', 'TUTOR_ACCOUNT_LINKED', 'TUTOR_ACCOUNT_UNLINKED')),
    "actor_id" diksha_id NOT NULL,
    "actor_role" text NOT NULL,
    "from_status" text CHECK ("from_status" IN ('active', 'inactive', 'suspended', 'archived')),
    "to_status" text CHECK ("to_status" IN ('active', 'inactive', 'suspended', 'archived')),
    "fields" jsonb DEFAULT '[]'::jsonb,
    "reason" text DEFAULT '',
    "id" diksha_id PRIMARY KEY DEFAULT new_diksha_id(),
    "created_at" timestamptz DEFAULT now(),
    "__v" numeric DEFAULT 0,
    UNIQUE (institute_id, id)
);

ALTER TABLE "academic_sessions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "academic_sessions" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "academic_sessions" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "academic_sessions" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "academic_sessions" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "academic_session_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "academic_session_events" ADD FOREIGN KEY (institute_id, "session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "academic_session_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcements" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "announcements" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "announcements" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "announcements" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcements" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcements" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcement_attachments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "announcement_attachments" ADD FOREIGN KEY (institute_id, "announcement_id") REFERENCES "announcements" (institute_id, id);

ALTER TABLE "announcement_attachments" ADD FOREIGN KEY (institute_id, "uploaded_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcement_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

-- The append-only event retains the original ID after a draft announcement is hard-deleted.

ALTER TABLE "announcement_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "announcement_receipts" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "announcement_receipts" ADD FOREIGN KEY (institute_id, "announcement_id") REFERENCES "announcements" (institute_id, id);

ALTER TABLE "announcement_receipts" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "parent_assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "published_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "closed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessments" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "started_by_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "invalidated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_attempts" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "attempt_id") REFERENCES "assessment_attempts" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "evaluated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "finalized_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_evaluations" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_questions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assessment_questions" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "assessment_questions" ADD FOREIGN KEY (institute_id, "question_id") REFERENCES "questions" (institute_id, id);

ALTER TABLE "assessment_questions" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_questions" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assessment_responses" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assessment_responses" ADD FOREIGN KEY (institute_id, "attempt_id") REFERENCES "assessment_attempts" (institute_id, id);

ALTER TABLE "assessment_responses" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "assessment_responses" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "assessment_responses" ADD FOREIGN KEY (institute_id, "question_id") REFERENCES "questions" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "deleted_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignments" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "assignment_id") REFERENCES "assignments" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "submitted_by_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "evaluated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "assignment_submissions" ADD FOREIGN KEY (institute_id, "previous_submission_id") REFERENCES "assignment_submissions" (institute_id, id);

ALTER TABLE "attendance_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "attendance_events" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "attendance_events" ADD FOREIGN KEY (institute_id, "session_id") REFERENCES "attendance_sessions" (institute_id, id);

ALTER TABLE "attendance_events" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "attendance_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "timetable_entry_id") REFERENCES "timetables" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "teacher_id") REFERENCES "tutors" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "marked_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "finalized_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "deleted_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "attendance_sessions" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "batches" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "batches" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "batches" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "batches" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "batches" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "batch_analytics_snapshots" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "batch_analytics_snapshots" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "branches" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "branches" ADD FOREIGN KEY ("created_by") REFERENCES "users" (id);

ALTER TABLE "branches" ADD FOREIGN KEY ("updated_by") REFERENCES "users" (id);

ALTER TABLE "communities" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "communities" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_attachments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_attachments" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_attachments" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_attachments" ADD FOREIGN KEY (institute_id, "post_id") REFERENCES "community_posts" (institute_id, id);

ALTER TABLE "community_attachments" ADD FOREIGN KEY (institute_id, "uploaded_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "post_id") REFERENCES "community_posts" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "author_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "parent_comment_id") REFERENCES "community_comments" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "removed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_comments" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_moderation_logs" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_moderation_logs" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_moderation_logs" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_moderation_logs" ADD FOREIGN KEY (institute_id, "target_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_moderation_logs" ADD FOREIGN KEY (institute_id, "moderator_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "author_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "pinned_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "locked_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "removed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_posts" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_reactions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_reactions" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_reactions" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_reactions" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_reports" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "community_reports" ADD FOREIGN KEY (institute_id, "community_id") REFERENCES "communities" (institute_id, id);

ALTER TABLE "community_reports" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "community_reports" ADD FOREIGN KEY (institute_id, "target_author_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_reports" ADD FOREIGN KEY (institute_id, "reporter_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "community_reports" ADD FOREIGN KEY (institute_id, "reviewed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "counters" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "courses" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "courses" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "courses" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "courses" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "course_subjects" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "student_fee_id") REFERENCES "student_fees" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "installment_id") REFERENCES "fee_installments" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "requested_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "approved_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "rejected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_adjustments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY (institute_id, "student_fee_id") REFERENCES "student_fees" (institute_id, id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_installments" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "fee_structures" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "files" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "files" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "files" ADD FOREIGN KEY (institute_id, "uploaded_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "files" ADD FOREIGN KEY (institute_id, "deleted_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "files" ADD FOREIGN KEY (institute_id, "replaced_by_file_id") REFERENCES "files" (institute_id, id);

ALTER TABLE "files" ADD FOREIGN KEY (institute_id, "replaces_file_id") REFERENCES "files" (institute_id, id);

ALTER TABLE "memberships" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "memberships" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "notifications" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "notifications" ADD FOREIGN KEY (institute_id, "recipient_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "notifications" ADD FOREIGN KEY (institute_id, "sender_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "notification_preferences" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "notification_preferences" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "parents" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "parents" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "parents" ADD FOREIGN KEY (institute_id, "linked_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "parents" ADD FOREIGN KEY (institute_id, "linked_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "parents" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "parents" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "parent_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "parent_events" ADD FOREIGN KEY (institute_id, "parent_id") REFERENCES "parents" (institute_id, id);

ALTER TABLE "parent_events" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "parent_events" ADD FOREIGN KEY (institute_id, "relationship_id") REFERENCES "student_guardians" (institute_id, id);

ALTER TABLE "parent_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "student_fee_id") REFERENCES "student_fees" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "collected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "verified_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "rejected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "reversed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "replaces_payment_id") REFERENCES "payments" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payments" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY (institute_id, "payment_id") REFERENCES "payments" (institute_id, id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY (institute_id, "student_fee_id") REFERENCES "student_fees" (institute_id, id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY (institute_id, "installment_id") REFERENCES "fee_installments" (institute_id, id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_allocations" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_audit_logs" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payment_audit_logs" ADD FOREIGN KEY (institute_id, "payment_id") REFERENCES "payments" (institute_id, id);

ALTER TABLE "payment_audit_logs" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "payment_id") REFERENCES "payments" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "requested_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "approved_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "rejected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_corrections" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_receipt_counters" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "payment_id") REFERENCES "payments" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "student_fee_id") REFERENCES "student_fees" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "requested_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "approved_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "rejected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "processed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "payment_refunds" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "plans" ADD FOREIGN KEY ("created_by") REFERENCES "users" (id);

ALTER TABLE "plans" ADD FOREIGN KEY ("updated_by") REFERENCES "users" (id);

ALTER TABLE "plan_entitlements" ADD FOREIGN KEY ("plan_id") REFERENCES "plans" (id);

ALTER TABLE "push_subscriptions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "push_subscriptions" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "questions" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "owner_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_banks" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_bank_items" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "question_bank_items" ADD FOREIGN KEY (institute_id, "question_bank_id") REFERENCES "question_banks" (institute_id, id);

ALTER TABLE "question_bank_items" ADD FOREIGN KEY (institute_id, "question_id") REFERENCES "questions" (institute_id, id);

ALTER TABLE "question_bank_items" ADD FOREIGN KEY (institute_id, "added_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "evaluation_id") REFERENCES "assessment_evaluations" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "attempt_id") REFERENCES "assessment_attempts" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "question_id") REFERENCES "questions" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "response_id") REFERENCES "assessment_responses" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "evaluator_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_evaluations" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "question_versions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "question_versions" ADD FOREIGN KEY (institute_id, "question_id") REFERENCES "questions" (institute_id, id);

ALTER TABLE "question_versions" ADD FOREIGN KEY (institute_id, "changed_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "owner_student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "quizzes" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "quiz_id") REFERENCES "quizzes" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "started_by_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "quiz_attempts" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "assessment_id") REFERENCES "assessments" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "quiz_id") REFERENCES "quizzes" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "evaluation_id") REFERENCES "assessment_evaluations" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "finalized_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "published_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "unpublished_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "last_corrected_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "results" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "result_audit_histories" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "result_audit_histories" ADD FOREIGN KEY (institute_id, "result_id") REFERENCES "results" (institute_id, id);

ALTER TABLE "result_audit_histories" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "result_audit_histories" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "storage_quotas" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "students" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "students" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "students" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "students" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "students" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_analytics_snapshots" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "student_analytics_snapshots" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "student_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "student_events" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "student_events" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "student_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "fee_structure_id") REFERENCES "fee_structures" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "assigned_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "cancelled_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_fees" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY (institute_id, "student_id") REFERENCES "students" (institute_id, id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY (institute_id, "parent_id") REFERENCES "parents" (institute_id, id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY (institute_id, "unlinked_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "student_guardians" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "course_id") REFERENCES "courses" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "file_id") REFERENCES "files" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "deleted_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_materials" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_material_access_logs" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "study_material_access_logs" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_material_access_logs" ADD FOREIGN KEY (institute_id, "material_id") REFERENCES "study_materials" (institute_id, id);

ALTER TABLE "study_material_bookmarks" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "study_material_bookmarks" ADD FOREIGN KEY (institute_id, "user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "study_material_bookmarks" ADD FOREIGN KEY (institute_id, "material_id") REFERENCES "study_materials" (institute_id, id);

ALTER TABLE "subjects" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "subjects" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "subjects" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "subjects" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "subscriptions" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "subscriptions" ADD FOREIGN KEY ("plan_id") REFERENCES "plans" (id);

ALTER TABLE "subscriptions" ADD FOREIGN KEY ("created_by") REFERENCES "users" (id);

ALTER TABLE "subscriptions" ADD FOREIGN KEY ("updated_by") REFERENCES "users" (id);

ALTER TABLE "subscription_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "subscription_events" ADD FOREIGN KEY (institute_id, "subscription_id") REFERENCES "subscriptions" (institute_id, id);

ALTER TABLE "subscription_events" ADD FOREIGN KEY ("from_plan_id") REFERENCES "plans" (id);

ALTER TABLE "subscription_events" ADD FOREIGN KEY ("to_plan_id") REFERENCES "plans" (id);

ALTER TABLE "subscription_events" ADD FOREIGN KEY ("actor_id") REFERENCES "users" (id);

ALTER TABLE "timetables" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "academic_session_id") REFERENCES "academic_sessions" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "batch_id") REFERENCES "batches" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "subject_id") REFERENCES "subjects" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "teacher_id") REFERENCES "tutors" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "timetables" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutors" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "tutors" ADD FOREIGN KEY (institute_id, "archived_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutors" ADD FOREIGN KEY (institute_id, "linked_user_id") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutors" ADD FOREIGN KEY (institute_id, "linked_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutors" ADD FOREIGN KEY (institute_id, "created_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutors" ADD FOREIGN KEY (institute_id, "updated_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutor_branch_assignments" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "tutor_branch_assignments" ADD FOREIGN KEY (institute_id, "tutor_id") REFERENCES "tutors" (institute_id, id);

ALTER TABLE "tutor_branch_assignments" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "tutor_branch_assignments" ADD FOREIGN KEY (institute_id, "assigned_by") REFERENCES "users" (institute_id, id);

ALTER TABLE "tutor_events" ADD FOREIGN KEY ("institute_id") REFERENCES "institutes" (id);

ALTER TABLE "tutor_events" ADD FOREIGN KEY (institute_id, "tutor_id") REFERENCES "tutors" (institute_id, id);

ALTER TABLE "tutor_events" ADD FOREIGN KEY (institute_id, "branch_id") REFERENCES "branches" (institute_id, id);

ALTER TABLE "tutor_events" ADD FOREIGN KEY (institute_id, "actor_id") REFERENCES "users" (institute_id, id);

CREATE UNIQUE INDEX "idx_session_institute_code_unique" ON "academic_sessions" ("institute_id", "session_code") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_session_institute_current_unique" ON "academic_sessions" ("institute_id", "is_current") NULLS NOT DISTINCT WHERE "is_current" = true;

CREATE INDEX "idx_session_institute_list" ON "academic_sessions" ("institute_id", "archived_at", "status", "start_date" DESC);

CREATE INDEX "idx_session_branch_list" ON "academic_sessions" ("institute_id", "branch_id", "archived_at", "start_date" DESC);

CREATE INDEX "idx_session_event_session_time" ON "academic_session_events" ("institute_id", "session_id", "created_at" DESC);

CREATE INDEX "idx_session_event_institute_time" ON "academic_session_events" ("institute_id", "created_at" DESC);

CREATE INDEX "idx_ann_institute_feed" ON "announcements" ("institute_id", "status", "archived_at", "is_pinned" DESC, "published_at" DESC);

CREATE INDEX "idx_ann_scheduled_due" ON "announcements" ("institute_id", "status", "scheduled_at");

CREATE INDEX "idx_ann_expires_due" ON "announcements" ("institute_id", "status", "expires_at");

CREATE INDEX "idx_ann_creator_list" ON "announcements" ("institute_id", "created_by", "archived_at", "created_at" DESC);

CREATE INDEX "idx_ann_attachment_lookup" ON "announcement_attachments" ("institute_id", "announcement_id", "created_at");

CREATE INDEX "idx_ann_event_ann_time" ON "announcement_events" ("institute_id", "announcement_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_ann_receipt_unique" ON "announcement_receipts" ("institute_id", "announcement_id", "user_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_ann_receipt_ann_status" ON "announcement_receipts" ("institute_id", "announcement_id", "status");

CREATE INDEX "idx_ann_receipt_user_status" ON "announcement_receipts" ("institute_id", "user_id", "status");

CREATE INDEX "idx_asm_inst_status_created" ON "assessments" ("institute_id", "status", "created_at" DESC);

CREATE INDEX "idx_asm_inst_subj_course" ON "assessments" ("institute_id", "subject_id", "course_id", "status");

CREATE INDEX "idx_asm_inst_creator" ON "assessments" ("institute_id", "created_by", "status");

CREATE INDEX "idx_asm_inst_sched_pub" ON "assessments" ("institute_id", "status", "scheduled_publish_at");

CREATE INDEX "idx_asm_inst_window" ON "assessments" ("institute_id", "status", "starts_at", "ends_at");

CREATE UNIQUE INDEX "idx_asm_idempotency" ON "assessments" ("institute_id", "created_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_attempt_unique_number" ON "assessment_attempts" ("institute_id", "assessment_id", "student_id", "attempt_number") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_attempt_single_active" ON "assessment_attempts" ("institute_id", "assessment_id", "student_id") NULLS NOT DISTINCT WHERE "status" = 'in_progress';

CREATE INDEX "idx_attempt_student_status" ON "assessment_attempts" ("institute_id", "student_id", "status", "created_at" DESC);

CREATE INDEX "idx_attempt_assessment_status" ON "assessment_attempts" ("institute_id", "assessment_id", "status");

CREATE INDEX "idx_attempt_expiry_sweep" ON "assessment_attempts" ("status", "expires_at");

CREATE UNIQUE INDEX "idx_attempt_start_idem" ON "assessment_attempts" ("institute_id", "started_by_user_id", "client_start_request_id") NULLS NOT DISTINCT WHERE "client_start_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_aeval_attempt_unique" ON "assessment_evaluations" ("institute_id", "attempt_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_aeval_asm_student" ON "assessment_evaluations" ("institute_id", "assessment_id", "student_id", "attempt_number" DESC);

CREATE INDEX "idx_aeval_status" ON "assessment_evaluations" ("institute_id", "evaluation_status", "updated_at" DESC);

CREATE INDEX "idx_aeval_student" ON "assessment_evaluations" ("institute_id", "student_id", "evaluated_at" DESC);

CREATE UNIQUE INDEX "idx_aq_unique_item" ON "assessment_questions" ("institute_id", "assessment_id", "assessment_version", "question_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_aq_ordered" ON "assessment_questions" ("institute_id", "assessment_id", "assessment_version", "order");

CREATE INDEX "idx_aq_question_lookup" ON "assessment_questions" ("institute_id", "question_id");

CREATE UNIQUE INDEX "idx_resp_attempt_question_unique" ON "assessment_responses" ("institute_id", "attempt_id", "question_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_resp_attempt_order" ON "assessment_responses" ("institute_id", "attempt_id", "order");

CREATE INDEX "idx_asg_inst_status_due" ON "assignments" ("institute_id", "status", "due_at");

CREATE INDEX "idx_asg_inst_subject" ON "assignments" ("institute_id", "subject_id", "status", "due_at");

CREATE INDEX "idx_asg_creator" ON "assignments" ("institute_id", "created_by", "status", "created_at" DESC);

CREATE INDEX "idx_asg_scheduled" ON "assignments" ("status", "scheduled_at");

CREATE UNIQUE INDEX "idx_asg_idempotency" ON "assignments" ("institute_id", "created_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_sub_unique_attempt" ON "assignment_submissions" ("institute_id", "assignment_id", "student_id", "attempt_number") NULLS NOT DISTINCT;

CREATE INDEX "idx_sub_asg_status" ON "assignment_submissions" ("institute_id", "assignment_id", "status", "submitted_at" DESC);

CREATE INDEX "idx_sub_student_date" ON "assignment_submissions" ("institute_id", "student_id", "submitted_at" DESC);

CREATE UNIQUE INDEX "idx_sub_idempotency" ON "assignment_submissions" ("institute_id", "assignment_id", "student_id", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE INDEX "idx_att_event_session_time" ON "attendance_events" ("institute_id", "session_id", "created_at" DESC);

CREATE INDEX "idx_att_event_batch_time" ON "attendance_events" ("institute_id", "batch_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_att_session_unique" ON "attendance_sessions" ("institute_id", "batch_id", "date_key", "timetable_entry_id") NULLS NOT DISTINCT WHERE "archived_at" IS NULL;

CREATE INDEX "idx_att_branch_date" ON "attendance_sessions" ("institute_id", "branch_id", "archived_at", "attendance_date" DESC);

CREATE INDEX "idx_att_batch_date" ON "attendance_sessions" ("institute_id", "batch_id", "archived_at", "attendance_date" DESC);

CREATE INDEX "idx_att_teacher_date" ON "attendance_sessions" ("institute_id", "teacher_id", "archived_at", "attendance_date" DESC);

CREATE INDEX "idx_att_acad_date" ON "attendance_sessions" ("institute_id", "academic_session_id", "archived_at", "attendance_date" DESC);

CREATE INDEX "idx_att_subject_date" ON "attendance_sessions" ("institute_id", "subject_id", "archived_at", "attendance_date" DESC);

CREATE INDEX "idx_att_datekey_status" ON "attendance_sessions" ("institute_id", "archived_at", "date_key" DESC, "session_status");

CREATE UNIQUE INDEX "idx_batch_branch_code_unique" ON "batches" ("institute_id", "branch_id", "batch_code") NULLS NOT DISTINCT;

CREATE INDEX "idx_batch_branch_list" ON "batches" ("institute_id", "branch_id", "archived_at", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_banalytics_unique_scope" ON "batch_analytics_snapshots" ("institute_id", "batch_id", "scope_key") NULLS NOT DISTINCT;

CREATE INDEX "idx_banalytics_ttl" ON "batch_analytics_snapshots" ("expires_at");

CREATE UNIQUE INDEX "idx_branch_institute_slug_unique" ON "branches" ("institute_id", "slug") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_branch_institute_code_unique" ON "branches" ("institute_id", "code") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_branch_institute_headoffice_unique" ON "branches" ("institute_id") NULLS NOT DISTINCT WHERE "is_head_office" = true;

CREATE INDEX "idx_branch_institute_status" ON "branches" ("institute_id", "status");

CREATE INDEX "idx_branch_institute_name" ON "branches" ("institute_id", "name");

CREATE UNIQUE INDEX "idx_community_batch_unique" ON "communities" ("institute_id", "batch_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_community_branch_status" ON "communities" ("institute_id", "branch_id", "status", "archived_at", "updated_at" DESC);

CREATE INDEX "idx_comm_attachment_post" ON "community_attachments" ("institute_id", "post_id", "created_at");

CREATE INDEX "idx_comm_comment_thread" ON "community_comments" ("institute_id", "post_id", "parent_comment_id", "status", "created_at");

CREATE INDEX "idx_comm_comment_author" ON "community_comments" ("institute_id", "community_id", "author_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_comm_comment_idempotency" ON "community_comments" ("institute_id", "post_id", "author_id", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" > '';

CREATE INDEX "idx_comm_modlog_time" ON "community_moderation_logs" ("institute_id", "community_id", "created_at" DESC);

CREATE INDEX "idx_comm_modlog_warnings" ON "community_moderation_logs" ("institute_id", "community_id", "target_user_id", "action");

CREATE INDEX "idx_comm_post_feed" ON "community_posts" ("institute_id", "community_id", "status", "is_pinned" DESC, "created_at" DESC);

CREATE INDEX "idx_comm_post_type" ON "community_posts" ("institute_id", "community_id", "post_type", "status", "created_at" DESC);

CREATE INDEX "idx_comm_post_author" ON "community_posts" ("institute_id", "batch_id", "author_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_comm_post_idempotency" ON "community_posts" ("institute_id", "author_id", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" > '';

CREATE UNIQUE INDEX "idx_comm_reaction_unique" ON "community_reactions" ("institute_id", "target_type", "target_id", "user_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_comm_reaction_counts" ON "community_reactions" ("institute_id", "target_type", "target_id", "reaction_type");

CREATE UNIQUE INDEX "idx_comm_report_unique_pending" ON "community_reports" ("institute_id", "reporter_id", "target_type", "target_id") NULLS NOT DISTINCT WHERE "status" = 'pending';

CREATE INDEX "idx_comm_report_queue" ON "community_reports" ("institute_id", "community_id", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_counter_institute_key_unique" ON "counters" ("institute_id", "key") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_course_institute_code_unique" ON "courses" ("institute_id", "course_code") NULLS NOT DISTINCT;

CREATE INDEX "idx_course_institute_list" ON "courses" ("institute_id", "status", "name");

CREATE UNIQUE INDEX "idx_coursesubject_active_unique" ON "course_subjects" ("institute_id", "course_id", "subject_id") NULLS NOT DISTINCT WHERE "status" = 'active';

CREATE UNIQUE INDEX "idx_coursesubject_active_order_unique" ON "course_subjects" ("institute_id", "course_id", "order") NULLS NOT DISTINCT WHERE "status" = 'active';

CREATE INDEX "idx_coursesubject_course_list" ON "course_subjects" ("institute_id", "course_id", "status", "order");

CREATE INDEX "idx_coursesubject_subject_list" ON "course_subjects" ("institute_id", "subject_id", "status");

CREATE UNIQUE INDEX "idx_fee_adjustment_idempotency" ON "fee_adjustments" ("institute_id", "idempotency_key") NULLS NOT DISTINCT WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "idx_fee_adjustment_fee_history" ON "fee_adjustments" ("institute_id", "student_fee_id", "created_at" DESC);

CREATE INDEX "idx_fee_adjustment_status" ON "fee_adjustments" ("institute_id", "approval_status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_fee_installment_unique_seq" ON "fee_installments" ("institute_id", "student_fee_id", "installment_number") NULLS NOT DISTINCT WHERE "archived_at" IS NULL;

CREATE INDEX "idx_fee_installment_student_due" ON "fee_installments" ("institute_id", "student_id", "status", "due_date");

CREATE INDEX "idx_fee_installment_due_status" ON "fee_installments" ("institute_id", "status", "due_date");

CREATE UNIQUE INDEX "idx_fee_structure_unique_code" ON "fee_structures" ("institute_id", "structure_code") NULLS NOT DISTINCT WHERE "archived_at" IS NULL;

CREATE INDEX "idx_fee_structure_session_status" ON "fee_structures" ("institute_id", "academic_session_id", "status");

CREATE INDEX "idx_fee_structure_branch_status" ON "fee_structures" ("institute_id", "branch_id", "status");

CREATE INDEX "idx_file_inst_cat_status" ON "files" ("institute_id", "category", "status", "created_at" DESC);

CREATE INDEX "idx_file_inst_branch_status" ON "files" ("institute_id", "branch_id", "status", "created_at" DESC);

CREATE INDEX "idx_file_resource" ON "files" ("institute_id", "resource_type_ref", "resource_id", "status");

CREATE INDEX "idx_file_uploader" ON "files" ("institute_id", "uploaded_by", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_file_public_id" ON "files" ("institute_id", "public_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_file_checksum" ON "files" ("institute_id", "checksum_sha256", "status");

CREATE UNIQUE INDEX "idx_file_idempotency" ON "files" ("institute_id", "uploaded_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE INDEX "idx_file_lifecycle_cleanup" ON "files" ("status", "deleted_at");

CREATE UNIQUE INDEX ON "memberships" ("user_id", "institute_id", "role") NULLS NOT DISTINCT;

CREATE INDEX ON "memberships" ("user_id", "institute_id");

CREATE INDEX ON "memberships" ("institute_id", "role");

CREATE INDEX ON "notifications" ("recipient_user_id");

CREATE INDEX ON "notifications" ("category");

CREATE INDEX ON "notifications" ("read");

CREATE INDEX ON "notifications" ("archived");

CREATE INDEX ON "notifications" ("expires_at");

CREATE INDEX "idx_notif_user_unread" ON "notifications" ("institute_id", "recipient_user_id", "read", "created_at" DESC);

CREATE INDEX "idx_notif_user_cat" ON "notifications" ("institute_id", "recipient_user_id", "category", "created_at" DESC);

CREATE INDEX "idx_notif_user_archived" ON "notifications" ("institute_id", "recipient_user_id", "archived", "created_at" DESC);

CREATE UNIQUE INDEX "idx_notif_idempotency" ON "notifications" ("institute_id", "recipient_user_id", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE INDEX ON "notification_preferences" ("user_id");

CREATE UNIQUE INDEX "idx_notif_pref_user" ON "notification_preferences" ("institute_id", "user_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_parent_institute_list" ON "parents" ("institute_id", "status", "last_name", "first_name");

CREATE UNIQUE INDEX "idx_parent_institute_linked_user_unique" ON "parents" ("institute_id", "linked_user_id") NULLS NOT DISTINCT WHERE "linked_user_id" IS NOT NULL;

CREATE INDEX "idx_parent_event_parent_time" ON "parent_events" ("institute_id", "parent_id", "created_at" DESC);

CREATE INDEX "idx_parent_event_student_time" ON "parent_events" ("institute_id", "student_id", "created_at" DESC);

CREATE INDEX "idx_parent_event_institute_time" ON "parent_events" ("institute_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_payment_unique_receipt" ON "payments" ("institute_id", "receipt_number") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_payment_idempotency" ON "payments" ("institute_id", "idempotency_key") NULLS NOT DISTINCT WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "idx_payment_student_history" ON "payments" ("institute_id", "student_id", "received_at" DESC);

CREATE INDEX "idx_payment_fee_status" ON "payments" ("institute_id", "student_fee_id", "status");

CREATE INDEX "idx_payment_reporting" ON "payments" ("institute_id", "status", "payment_method", "received_at" DESC);

CREATE INDEX "idx_payment_branch_date" ON "payments" ("institute_id", "branch_id", "received_at" DESC);

CREATE UNIQUE INDEX "idx_payment_alloc_unique_pair" ON "payment_allocations" ("institute_id", "payment_id", "installment_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_payment_alloc_fee_status" ON "payment_allocations" ("institute_id", "student_fee_id", "status");

CREATE INDEX "idx_payment_audit_history" ON "payment_audit_logs" ("institute_id", "payment_id", "occurred_at" DESC);

CREATE INDEX "idx_payment_corr_payment_status" ON "payment_corrections" ("institute_id", "payment_id", "status");

CREATE INDEX "idx_payment_corr_status_date" ON "payment_corrections" ("institute_id", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_payment_receipt_counter_unique" ON "payment_receipt_counters" ("institute_id", "period_key") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_payment_refund_idempotency" ON "payment_refunds" ("institute_id", "idempotency_key") NULLS NOT DISTINCT WHERE "idempotency_key" IS NOT NULL;

CREATE INDEX "idx_payment_refund_payment_status" ON "payment_refunds" ("institute_id", "payment_id", "status");

CREATE INDEX "idx_payment_refund_status_date" ON "payment_refunds" ("institute_id", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_plan_code_unique" ON "plans" ("code") NULLS NOT DISTINCT;

CREATE INDEX "idx_plan_status_sort" ON "plans" ("status", "sort_order");

CREATE UNIQUE INDEX "idx_plan_entitlement_unique" ON "plan_entitlements" ("plan_id", "key") NULLS NOT DISTINCT;

CREATE INDEX ON "push_subscriptions" ("user_id");

CREATE UNIQUE INDEX "idx_push_sub_unique" ON "push_subscriptions" ("institute_id", "user_id", "endpoint") NULLS NOT DISTINCT;

CREATE INDEX "idx_push_sub_user" ON "push_subscriptions" ("institute_id", "user_id");

CREATE INDEX ON "questions" ("duplicate_signature");

CREATE INDEX "idx_q_inst_status_created" ON "questions" ("institute_id", "status", "created_at" DESC);

CREATE INDEX "idx_q_inst_subj_diff_type" ON "questions" ("institute_id", "subject_id", "difficulty", "question_type", "status");

CREATE INDEX "idx_q_inst_course_ch" ON "questions" ("institute_id", "course_id", "chapter_number", "status");

CREATE INDEX "idx_q_creator" ON "questions" ("institute_id", "created_by", "status", "created_at" DESC);

CREATE INDEX "idx_q_duplicate_sig" ON "questions" ("institute_id", "duplicate_signature", "status");

CREATE UNIQUE INDEX "idx_q_idempotency" ON "questions" ("institute_id", "created_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_qb_active_name_owner" ON "question_banks" ("institute_id", "name", "owner_id") NULLS NOT DISTINCT WHERE "status" = 'active';

CREATE INDEX "idx_qb_inst_list" ON "question_banks" ("institute_id", "status", "visibility", "created_at" DESC);

CREATE INDEX "idx_qb_subject" ON "question_banks" ("institute_id", "subject_id", "status");

CREATE INDEX "idx_qb_owner" ON "question_banks" ("institute_id", "owner_id", "status");

CREATE UNIQUE INDEX "idx_qb_idempotency" ON "question_banks" ("institute_id", "created_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_qbi_unique" ON "question_bank_items" ("institute_id", "question_bank_id", "question_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_qbi_bank_order" ON "question_bank_items" ("institute_id", "question_bank_id", "order", "added_at");

CREATE INDEX "idx_qbi_question_lookup" ON "question_bank_items" ("institute_id", "question_id");

CREATE UNIQUE INDEX "idx_qeval_attempt_question_unique" ON "question_evaluations" ("institute_id", "attempt_id", "question_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_qeval_eval_order" ON "question_evaluations" ("institute_id", "evaluation_id", "order");

CREATE INDEX "idx_qeval_asm_status" ON "question_evaluations" ("institute_id", "assessment_id", "status");

CREATE INDEX "idx_qeval_manual_queue" ON "question_evaluations" ("institute_id", "status", "requires_manual_review");

CREATE UNIQUE INDEX "idx_qver_unique" ON "question_versions" ("institute_id", "question_id", "version") NULLS NOT DISTINCT;

CREATE INDEX "idx_qver_history" ON "question_versions" ("institute_id", "question_id", "created_at" DESC);

CREATE INDEX "idx_quiz_status_created" ON "quizzes" ("institute_id", "status", "created_at" DESC);

CREATE INDEX "idx_quiz_self_practice" ON "quizzes" ("institute_id", "owner_student_id", "is_self_practice", "status");

CREATE INDEX "idx_quiz_subject_type" ON "quizzes" ("institute_id", "subject_id", "quiz_type", "status");

CREATE UNIQUE INDEX "idx_qatt_attempt_num_unique" ON "quiz_attempts" ("institute_id", "quiz_id", "student_id", "attempt_number") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_qatt_single_active_unique" ON "quiz_attempts" ("institute_id", "quiz_id", "student_id") NULLS NOT DISTINCT WHERE "status" = 'in_progress';

CREATE UNIQUE INDEX "idx_qatt_client_start_unique" ON "quiz_attempts" ("institute_id", "started_by_user_id", "client_start_request_id") NULLS NOT DISTINCT WHERE "client_start_request_id" IS NOT NULL;

CREATE INDEX "idx_qatt_student_history" ON "quiz_attempts" ("institute_id", "student_id", "submitted_at" DESC);

CREATE UNIQUE INDEX "idx_res_source_key_unique" ON "results" ("institute_id", "source_key") NULLS NOT DISTINCT;

CREATE INDEX "idx_res_scope_status" ON "results" ("institute_id", "status", "academic_session_id", "batch_id");

CREATE INDEX "idx_res_student_pub" ON "results" ("institute_id", "student_id", "status", "published_at" DESC);

CREATE INDEX "idx_res_assessment_stu" ON "results" ("institute_id", "assessment_id", "student_id");

CREATE INDEX "idx_res_quiz_stu" ON "results" ("institute_id", "quiz_id", "student_id");

CREATE INDEX "idx_res_batch_subj" ON "results" ("institute_id", "batch_id", "subject_id", "status");

CREATE INDEX "idx_raudit_res_ver" ON "result_audit_histories" ("institute_id", "result_id", "version" DESC);

CREATE INDEX "idx_raudit_stu_time" ON "result_audit_histories" ("institute_id", "student_id", "occurred_at" DESC);

CREATE UNIQUE INDEX "idx_quota_inst_unique" ON "storage_quotas" ("institute_id") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_student_institute_admission_unique" ON "students" ("institute_id", "admission_number") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_student_institute_dedupe_unique" ON "students" ("institute_id", "dedupe_key") NULLS NOT DISTINCT WHERE "dedupe_key" IS NOT NULL;

CREATE INDEX "idx_student_institute_list" ON "students" ("institute_id", "archived_at", "status", "admission_date" DESC);

CREATE INDEX "idx_student_branch_list" ON "students" ("institute_id", "branch_id", "archived_at", "status", "admission_date" DESC);

CREATE UNIQUE INDEX "idx_sanalytics_unique_scope" ON "student_analytics_snapshots" ("institute_id", "student_id", "scope_key") NULLS NOT DISTINCT;

CREATE INDEX "idx_sanalytics_ttl" ON "student_analytics_snapshots" ("expires_at");

CREATE INDEX "idx_student_event_student_time" ON "student_events" ("institute_id", "student_id", "created_at" DESC);

CREATE INDEX "idx_student_event_institute_time" ON "student_events" ("institute_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_student_fee_unique_assignment" ON "student_fees" ("institute_id", "student_id", "fee_structure_id", "academic_session_id") NULLS NOT DISTINCT WHERE "archived_at" IS NULL AND "status" IN ('pending', 'partially_paid', 'paid', 'overdue', 'waived');

CREATE INDEX "idx_student_fee_student_status" ON "student_fees" ("institute_id", "student_id", "status");

CREATE INDEX "idx_student_fee_cohort_status" ON "student_fees" ("institute_id", "academic_session_id", "batch_id", "status");

CREATE UNIQUE INDEX "idx_guardian_link_unique_active" ON "student_guardians" ("institute_id", "student_id", "parent_id") NULLS NOT DISTINCT WHERE "status" = 'active';

CREATE UNIQUE INDEX "idx_guardian_primary_unique_active" ON "student_guardians" ("institute_id", "student_id", "is_primary") NULLS NOT DISTINCT WHERE "is_primary" = true AND "status" = 'active';

CREATE INDEX "idx_guardian_parent_students" ON "student_guardians" ("institute_id", "parent_id", "status");

CREATE INDEX "idx_guardian_student_guardians" ON "student_guardians" ("institute_id", "student_id", "status");

CREATE INDEX "idx_mat_inst_status_pub" ON "study_materials" ("institute_id", "status", "published_at" DESC, "created_at" DESC);

CREATE INDEX "idx_mat_inst_subject" ON "study_materials" ("institute_id", "subject_id", "status", "chapter_number", "published_at" DESC);

CREATE INDEX "idx_mat_inst_course" ON "study_materials" ("institute_id", "course_id", "status", "published_at" DESC);

CREATE INDEX "idx_mat_inst_session" ON "study_materials" ("institute_id", "academic_session_id", "status", "published_at" DESC);

CREATE INDEX "idx_mat_inst_category" ON "study_materials" ("institute_id", "category", "status", "published_at" DESC);

CREATE INDEX "idx_mat_creator" ON "study_materials" ("institute_id", "created_by", "status", "created_at" DESC);

CREATE INDEX "idx_mat_scheduled" ON "study_materials" ("status", "scheduled_at");

CREATE UNIQUE INDEX "idx_mat_idempotency" ON "study_materials" ("institute_id", "created_by", "client_request_id") NULLS NOT DISTINCT WHERE "client_request_id" IS NOT NULL;

CREATE UNIQUE INDEX "idx_sm_access_unique" ON "study_material_access_logs" ("institute_id", "user_id", "material_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_sm_access_recent" ON "study_material_access_logs" ("institute_id", "user_id", "last_accessed_at" DESC);

CREATE UNIQUE INDEX "idx_sm_bookmark_unique" ON "study_material_bookmarks" ("institute_id", "user_id", "material_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_sm_bookmark_user_recent" ON "study_material_bookmarks" ("institute_id", "user_id", "created_at" DESC);

CREATE UNIQUE INDEX "idx_subject_institute_code_unique" ON "subjects" ("institute_id", "subject_code") NULLS NOT DISTINCT;

CREATE INDEX "idx_subject_institute_list" ON "subjects" ("institute_id", "status", "name");

CREATE UNIQUE INDEX "idx_subscription_one_effective" ON "subscriptions" ("institute_id") NULLS NOT DISTINCT WHERE "status" IN ('trialing', 'active', 'past_due', 'paused');

CREATE INDEX "idx_subscription_institute_history" ON "subscriptions" ("institute_id", "created_at" DESC);

CREATE INDEX "idx_subscription_status_trial_end" ON "subscriptions" ("status", "trial_end");

CREATE INDEX "idx_subscription_status_period_end" ON "subscriptions" ("status", "current_period_end");

CREATE INDEX "idx_subscription_plan" ON "subscriptions" ("plan_id");

CREATE INDEX "idx_subscription_event_institute_time" ON "subscription_events" ("institute_id", "created_at" DESC);

CREATE INDEX "idx_subscription_event_subscription_time" ON "subscription_events" ("subscription_id", "created_at" DESC);

CREATE INDEX "idx_timetable_batch_day" ON "timetables" ("institute_id", "batch_id", "day_of_week", "start_minutes");

CREATE INDEX "idx_timetable_teacher_day" ON "timetables" ("institute_id", "teacher_id", "day_of_week", "start_minutes");

CREATE INDEX "idx_timetable_branch_day_status" ON "timetables" ("institute_id", "branch_id", "day_of_week", "status");

CREATE UNIQUE INDEX "idx_tutor_institute_code_unique" ON "tutors" ("institute_id", "tutor_code") NULLS NOT DISTINCT;

CREATE UNIQUE INDEX "idx_tutor_institute_linked_user_unique" ON "tutors" ("institute_id", "linked_user_id") NULLS NOT DISTINCT WHERE "linked_user_id" IS NOT NULL;

CREATE INDEX "idx_tutor_institute_list" ON "tutors" ("institute_id", "archived_at", "status", "created_at" DESC);

CREATE UNIQUE INDEX "idx_tutor_branch_assignment_unique" ON "tutor_branch_assignments" ("institute_id", "tutor_id", "branch_id") NULLS NOT DISTINCT;

CREATE INDEX "idx_tutor_branch_assignment_tutor" ON "tutor_branch_assignments" ("institute_id", "tutor_id");

CREATE INDEX "idx_tutor_branch_assignment_branch" ON "tutor_branch_assignments" ("institute_id", "branch_id");

CREATE INDEX "idx_tutor_event_tutor_time" ON "tutor_events" ("institute_id", "tutor_id", "created_at" DESC);

CREATE INDEX "idx_tutor_event_institute_time" ON "tutor_events" ("institute_id", "created_at" DESC);

ALTER TABLE users ADD COLUMN linked_student_id diksha_id, ADD FOREIGN KEY (institute_id, linked_student_id) REFERENCES students (institute_id, id);

CREATE UNIQUE INDEX ON users (institute_id, linked_student_id) WHERE linked_student_id IS NOT NULL;
