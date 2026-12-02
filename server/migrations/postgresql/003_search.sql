CREATE INDEX idx_course_institute_text ON courses USING gin (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, ''))
);

CREATE INDEX idx_subject_institute_text ON subjects USING gin (
    to_tsvector('english', coalesce(name, '') || ' ' || coalesce(description, ''))
);

CREATE INDEX idx_q_text_search ON questions USING gin (
    to_tsvector('english', coalesce(question_text, '') || ' ' || coalesce(topic, '') || ' ' || coalesce(chapter_title, '') || ' ' || coalesce(tags::text, ''))
);
CREATE INDEX idx_q_tags ON questions USING gin (tags jsonb_path_ops);
CREATE INDEX idx_mat_inst_batch ON study_materials USING gin (batch_ids jsonb_path_ops);
CREATE INDEX idx_ann_target_batches ON announcements USING gin (target_batch_ids jsonb_path_ops);
CREATE INDEX idx_student_institute_search ON students USING gin (search_terms);
CREATE INDEX idx_tutor_institute_search ON tutors USING gin (search_terms);
