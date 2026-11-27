// client/src/components/studyMaterials/StudyMaterialFormModal.jsx
import React, { useEffect, useState } from 'react';
import { Button } from '../ui';
import { Input, Select, Textarea } from '../forms';
import { Alert, Modal } from '../feedback';
import { FileUploadZone } from '../files';
import { validateMaterialClientForm } from '../../utils/studyMaterialPresentation';

const makeInitialForm = (editing, meta) => ({
  title: editing?.title || '',
  description: editing?.description || '',
  category: editing?.category || meta?.categories?.[0] || 'Class Notes',
  materialType: editing?.materialType || 'file',
  fileId: editing?.fileId || editing?.file?.id || '',
  uploadedFileName: editing?.file?.originalName || '',
  externalUrl: editing?.externalUrl || '',
  branchId: editing?.branchId || '',
  academicSessionId: editing?.academicSessionId || '',
  courseId: editing?.courseId || '',
  subjectId: editing?.subjectId || '',
  chapterNumber: editing?.chapterNumber || '',
  chapterTitle: editing?.chapterTitle || '',
  topic: editing?.topic || '',
  audienceType: editing?.audienceType || 'institute',
  batchIds: (editing?.batchIds || []).map(String),
  parentVisible: Boolean(editing?.parentVisible),
  language: editing?.language || 'en',
  difficultyLevel: editing?.difficultyLevel || 'all',
  tagsText: (editing?.tags || []).join(', '),
  status: editing?.status || 'published',
  scheduledAt: editing?.scheduledAt ? new Date(editing.scheduledAt).toISOString().slice(0, 16) : '',
});

export const StudyMaterialFormModal = ({
  isOpen,
  onClose,
  editing = null,
  meta = {},
  onSubmit,
  saving = false,
  errorState = null,
}) => {
  const [form, setForm] = useState(() => makeInitialForm(editing, meta));
  const [clientErrors, setClientErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      setForm(makeInitialForm(editing, meta));
      setClientErrors({});
    }
  }, [isOpen, editing, meta]);

  const fieldErrors = { ...(errorState?.fieldErrors || {}), ...clientErrors };

  const toggleBatch = (id) => {
    setForm((prev) => {
      const exists = prev.batchIds.includes(id);
      return {
        ...prev,
        batchIds: exists ? prev.batchIds.filter((b) => b !== id) : [...prev.batchIds, id],
      };
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const errs = validateMaterialClientForm(form);
    if (Object.keys(errs).length > 0) {
      setClientErrors(errs);
      return;
    }

    const tags = form.tagsText
      .split(',')
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean)
      .slice(0, 15);

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: form.category,
      materialType: form.materialType,
      fileId: form.materialType === 'file' ? form.fileId : null,
      externalUrl: form.materialType === 'file' ? null : form.externalUrl.trim(),
      branchId: form.branchId || null,
      academicSessionId: form.academicSessionId || null,
      courseId: form.courseId || null,
      subjectId: form.subjectId || null,
      chapterNumber: form.chapterNumber ? Number(form.chapterNumber) : null,
      chapterTitle: form.chapterTitle.trim(),
      topic: form.topic.trim(),
      audienceType: form.audienceType,
      batchIds: form.audienceType === 'batches' ? form.batchIds : [],
      parentVisible: Boolean(form.parentVisible),
      language: form.language,
      difficultyLevel: form.difficultyLevel,
      tags,
    };

    if (!editing) {
      payload.status = form.status;
      if (form.status === 'scheduled' && form.scheduledAt) {
        payload.scheduledAt = new Date(form.scheduledAt).toISOString();
      }
      payload.clientRequestId = `sm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    } else {
      if (editing.updatedAt) payload.expectedUpdatedAt = editing.updatedAt;
      if (form.scheduledAt) payload.scheduledAt = new Date(form.scheduledAt).toISOString();
    }

    await onSubmit(payload);
  };

  const categories = meta.categories?.length ? meta.categories : ['Class Notes', 'PDF Notes', 'Worksheets', 'Other'];

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !saving && onClose()}
      title={editing ? 'Edit Study Material' : 'Add Study Material'}
      size="xl"
    >
      <form onSubmit={handleSave} className="space-y-4">
        {errorState?.message && <Alert variant="error">{errorState.message}</Alert>}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Material Title"
              value={form.title}
              onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              error={fieldErrors.title}
              placeholder="e.g. Chapter 3: Laws of Motion Complete Notes"
              required
            />
          </div>
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            options={categories.map((c) => ({ value: c, label: c }))}
          />
        </div>

        <Textarea
          label="Description"
          rows={2}
          value={form.description}
          onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
          placeholder="Summary or study instructions for students..."
        />

        {/* Resource Type & Module 21 Upload */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Resource Type"
            value={form.materialType}
            onChange={(e) => setForm((p) => ({ ...p, materialType: e.target.value }))}
            options={[
              { value: 'file', label: 'Uploaded File (PDF, Image, Doc)' },
              { value: 'external_link', label: 'External Learning Link' },
              { value: 'video_link', label: 'Video Resource Link' },
            ]}
          />
          <Select
            label="Difficulty"
            value={form.difficultyLevel}
            onChange={(e) => setForm((p) => ({ ...p, difficultyLevel: e.target.value }))}
            options={[
              { value: 'all', label: 'All Levels' },
              { value: 'beginner', label: 'Beginner' },
              { value: 'intermediate', label: 'Intermediate' },
              { value: 'advanced', label: 'Advanced' },
            ]}
          />
          <Select
            label="Language"
            value={form.language}
            onChange={(e) => setForm((p) => ({ ...p, language: e.target.value }))}
            options={[
              { value: 'en', label: 'English' },
              { value: 'hi', label: 'Hindi' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </div>

        {form.materialType === 'file' ? (
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
            {form.fileId && (
              <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                <span>
                  Attached file: <strong>{form.uploadedFileName || form.fileId}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, fileId: '', uploadedFileName: '' }))}
                  className="font-semibold underline"
                >
                  Change file
                </button>
              </div>
            )}
            {!form.fileId && (
              <FileUploadZone
                defaultCategory="study_material"
                allowedCategories={['study_material']}
                onUploaded={(fileDoc) =>
                  setForm((p) => ({
                    ...p,
                    fileId: fileDoc._id,
                    uploadedFileName: fileDoc.originalName,
                  }))
                }
              />
            )}
            {fieldErrors.fileId && <p className="text-xs text-rose-600">{fieldErrors.fileId}</p>}
          </div>
        ) : (
          <Input
            label="Resource URL (http:// or https://)"
            value={form.externalUrl}
            onChange={(e) => setForm((p) => ({ ...p, externalUrl: e.target.value }))}
            error={fieldErrors.externalUrl}
            placeholder="https://..."
          />
        )}

        {/* Academic classification */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Course"
            value={form.courseId}
            onChange={(e) => setForm((p) => ({ ...p, courseId: e.target.value }))}
            error={fieldErrors.courseId}
            options={[
              { value: '', label: 'Optional course' },
              ...(meta.courses || []).map((c) => ({ value: c._id, label: c.name })),
            ]}
          />
          <Select
            label="Subject"
            value={form.subjectId}
            onChange={(e) => setForm((p) => ({ ...p, subjectId: e.target.value }))}
            error={fieldErrors.subjectId}
            options={[
              { value: '', label: 'Optional subject' },
              ...(meta.subjects || []).map((s) => ({ value: s._id, label: s.name })),
            ]}
          />
          <Select
            label="Academic Session"
            value={form.academicSessionId}
            onChange={(e) => setForm((p) => ({ ...p, academicSessionId: e.target.value }))}
            error={fieldErrors.academicSessionId}
            options={[
              { value: '', label: 'Optional session' },
              ...(meta.sessions || []).map((s) => ({ value: s._id, label: s.name })),
            ]}
          />
          <Select
            label="Branch"
            value={form.branchId}
            onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))}
            options={[
              { value: '', label: 'All / Auto branch' },
              ...(meta.branches || []).map((b) => ({ value: b._id, label: b.name })),
            ]}
          />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            label="Chapter Number"
            type="number"
            min="1"
            max="999"
            value={form.chapterNumber}
            onChange={(e) => setForm((p) => ({ ...p, chapterNumber: e.target.value }))}
            placeholder="e.g. 1"
          />
          <Input
            label="Chapter Title"
            value={form.chapterTitle}
            onChange={(e) => setForm((p) => ({ ...p, chapterTitle: e.target.value }))}
            placeholder="e.g. Kinematics"
          />
          <Input
            label="Topic"
            value={form.topic}
            onChange={(e) => setForm((p) => ({ ...p, topic: e.target.value }))}
            placeholder="e.g. Projectile Motion"
          />
        </div>

        {/* Audience & Publishing */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Audience Scope"
            value={form.audienceType}
            onChange={(e) => setForm((p) => ({ ...p, audienceType: e.target.value }))}
            options={[
              { value: 'institute', label: 'Entire Institute' },
              { value: 'batches', label: 'Selected Batches' },
              { value: 'course', label: 'Course Scope' },
              { value: 'subject', label: 'Subject Scope' },
              { value: 'academic_session', label: 'Academic Session' },
            ]}
          />
          {!editing && (
            <Select
              label="Publication Status"
              value={form.status}
              onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
              options={[
                { value: 'published', label: 'Publish Immediately' },
                { value: 'draft', label: 'Save as Draft' },
                { value: 'scheduled', label: 'Schedule Publication' },
              ]}
            />
          )}
          {(form.status === 'scheduled' || editing?.status === 'scheduled') && (
            <Input
              label="Scheduled Publish Time"
              type="datetime-local"
              value={form.scheduledAt}
              onChange={(e) => setForm((p) => ({ ...p, scheduledAt: e.target.value }))}
              error={fieldErrors.scheduledAt}
            />
          )}
        </div>

        {form.audienceType === 'batches' && (
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">Target Batches</label>
            <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 p-2.5 bg-slate-50 max-h-36 overflow-y-auto">
              {(meta.batches || []).length === 0 ? (
                <p className="text-xs text-slate-500">No active batches available.</p>
              ) : (
                meta.batches.map((b) => {
                  const checked = form.batchIds.includes(String(b._id));
                  return (
                    <label
                      key={b._id}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs cursor-pointer ${
                        checked ? 'border-primary-500 bg-primary-50 text-primary-800' : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleBatch(String(b._id))}
                        className="rounded border-slate-300"
                      />
                      {b.name}
                    </label>
                  );
                })
              )}
            </div>
            {fieldErrors.batchIds && <p className="text-xs text-rose-600">{fieldErrors.batchIds}</p>}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 items-center">
          <Input
            label="Tags (comma-separated)"
            value={form.tagsText}
            onChange={(e) => setForm((p) => ({ ...p, tagsText: e.target.value }))}
            placeholder="physics, formula, revision"
          />
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 pt-4 cursor-pointer">
            <input
              type="checkbox"
              checked={form.parentVisible}
              onChange={(e) => setForm((p) => ({ ...p, parentVisible: e.target.checked }))}
              className="rounded border-slate-300"
            />
            Allow linked Parents to view this material (read-only)
          </label>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Study Material'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default StudyMaterialFormModal;
