// client/src/components/announcements/AnnouncementForm.jsx
import React, { useEffect, useState } from 'react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';
import { Alert } from '../feedback';
import AudienceSelector from './AudienceSelector';
import AttachmentUploader from './AttachmentUploader';

const buildInitialForm = (editing, isTeacher) => ({
  title: editing?.title || '',
  description: editing?.description || '',
  content: editing?.content || '',
  category: editing?.category || 'General Notice',
  priority: editing?.priority || 'normal',
  audienceType: editing?.audienceType || (isTeacher ? 'batches' : 'institute'),
  targetRoles: editing?.targetRoles || [],
  targetBatchIds: editing?.targetBatchIds || [],
  targetUserIds: editing?.targetUserIds || [],
  academicSessionId: editing?.academicSessionId || null,
  branchId: editing?.branchId || null,
  isPinned: Boolean(editing?.isPinned),
  requiresAcknowledgement: Boolean(editing?.requiresAcknowledgement),
  scheduledAt: editing?.scheduledAt ? new Date(editing.scheduledAt).toISOString().slice(0, 16) : '',
  expiresAt: editing?.expiresAt ? new Date(editing.expiresAt).toISOString().slice(0, 16) : '',
});

export const AnnouncementForm = ({
  editing = null,
  meta = {},
  isTeacher = false,
  onSubmit,
  onDeleteAttachment,
  onCancel,
  saving = false,
  errorState = null,
}) => {
  const [form, setForm] = useState(() => buildInitialForm(editing, isTeacher));
  const [queuedFiles, setQueuedFiles] = useState([]);
  const [clientErrors, setClientErrors] = useState({});

  useEffect(() => {
    setForm(buildInitialForm(editing, isTeacher));
    setQueuedFiles([]);
    setClientErrors({});
  }, [editing, isTeacher]);

  const categories = meta.categories?.length
    ? meta.categories
    : ['General Notice', 'Academic Update', 'Examination Notice', 'Holiday Notice', 'Fee Reminder', 'Event Announcement', 'Urgent Notice', 'Batch Update'];

  const fieldErrors = { ...(errorState?.fieldErrors || {}), ...clientErrors };

  const validateClient = (action) => {
    const errs = {};
    if (!form.title.trim() || form.title.trim().length < 3) errs.title = 'Title must be at least 3 characters.';
    if (!form.content.trim() || form.content.trim().length < 3) errs.content = 'Content must be at least 3 characters.';
    if (form.audienceType === 'roles' && !form.targetRoles.length) errs.targetRoles = 'Select at least one role.';
    if (form.audienceType === 'batches' && !form.targetBatchIds.length) errs.targetBatchIds = 'Select at least one batch.';
    if (form.audienceType === 'individual' && !form.targetUserIds.length) errs.targetUserIds = 'Select at least one recipient.';
    if (form.audienceType === 'academic_session' && !form.academicSessionId) errs.academicSessionId = 'Select an academic session.';
    if (action === 'schedule' && !form.scheduledAt) errs.scheduledAt = 'Choose a future scheduled date/time.';
    if (form.scheduledAt && form.expiresAt && new Date(form.expiresAt) <= new Date(form.scheduledAt)) {
      errs.expiresAt = 'Expiry date must be later than scheduled publish time.';
    }
    setClientErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleAction = async (action) => {
    if (!validateClient(action)) return;
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      content: form.content.trim(),
      category: form.category,
      priority: form.priority,
      audienceType: form.audienceType,
      targetRoles: form.audienceType === 'roles' ? form.targetRoles : [],
      targetBatchIds: form.audienceType === 'batches' ? form.targetBatchIds : [],
      targetUserIds: form.audienceType === 'individual' ? form.targetUserIds : [],
      academicSessionId: form.audienceType === 'academic_session' ? form.academicSessionId : null,
      branchId: form.branchId || null,
      isPinned: form.isPinned,
      requiresAcknowledgement: form.requiresAcknowledgement,
      scheduledAt: form.scheduledAt ? new Date(form.scheduledAt).toISOString() : null,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
    };
    if (!editing) payload.action = action;
    else if (editing.updatedAt) payload.expectedUpdatedAt = editing.updatedAt;

    await onSubmit({ payload, action, queuedFiles });
  };

  return (
    <Card>
      <Card.Header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            {editing ? 'Edit Announcement' : 'Create Announcement'}
          </h2>
          <p className="text-xs text-slate-500">Target intended institute audiences with optional acknowledgement tracking</p>
        </div>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
      </Card.Header>
      <Card.Body className="space-y-4">
        {errorState?.message && (
          <Alert variant="error" title="Could not save announcement">
            {errorState.message}
          </Alert>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Input
              label="Announcement Title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Mid-Term Examination Schedule Released"
              error={fieldErrors.title}
              required
            />
          </div>
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            options={categories.map((c) => ({ value: c, label: c }))}
            error={fieldErrors.category}
          />
        </div>

        <Input
          label="Short Summary Preview (Optional)"
          value={form.description}
          onChange={(e) => setForm({ ...form, description: e.target.value })}
          placeholder="Concise preview line shown in notification feeds"
          error={fieldErrors.description}
        />

        <div className="space-y-1">
          <label className="block text-sm font-medium text-slate-700" htmlFor="announcement-content">
            Announcement Content *
          </label>
          <textarea
            id="announcement-content"
            rows={5}
            value={form.content}
            onChange={(e) => setForm({ ...form, content: e.target.value })}
            placeholder="Write the detailed notice, instructions, and links..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          {fieldErrors.content && <p className="text-xs text-rose-600">{fieldErrors.content}</p>}
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="Priority"
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            options={[
              { value: 'low', label: 'Low' },
              { value: 'normal', label: 'Normal' },
              { value: 'high', label: 'High' },
              { value: 'urgent', label: 'Urgent' },
            ]}
          />
          <Input
            label="Schedule Publish Time (Optional)"
            type="datetime-local"
            value={form.scheduledAt}
            onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
            error={fieldErrors.scheduledAt}
          />
          <Input
            label="Expiry Date/Time (Optional)"
            type="datetime-local"
            value={form.expiresAt}
            onChange={(e) => setForm({ ...form, expiresAt: e.target.value })}
            error={fieldErrors.expiresAt}
          />
        </div>

        <div className="flex flex-wrap gap-6 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.isPinned}
              onChange={(e) => setForm({ ...form, isPinned: e.target.checked })}
              className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
            />
            Pin to top of announcement feed
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={form.requiresAcknowledgement}
              onChange={(e) => setForm({ ...form, requiresAcknowledgement: e.target.checked })}
              className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
            />
            Require recipient acknowledgement
          </label>
        </div>

        <AudienceSelector form={form} onChange={setForm} isTeacher={isTeacher} meta={meta} fieldErrors={fieldErrors} />

        <AttachmentUploader
          existingAttachments={editing?.attachments || []}
          queuedFiles={queuedFiles}
          onQueueFilesChange={setQueuedFiles}
          onDeleteExistingAttachment={onDeleteAttachment}
          disabled={saving}
        />

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          {!editing ? (
            <>
              <Button type="button" variant="secondary" disabled={saving} onClick={() => handleAction('draft')}>
                Save Draft
              </Button>
              {form.scheduledAt && (
                <Button type="button" variant="secondary" disabled={saving} onClick={() => handleAction('schedule')}>
                  Schedule Publish
                </Button>
              )}
              <Button type="button" disabled={saving} onClick={() => handleAction('publish')}>
                {saving ? 'Publishing…' : 'Publish Now'}
              </Button>
            </>
          ) : (
            <Button type="button" disabled={saving} onClick={() => handleAction('update')}>
              {saving ? 'Saving Changes…' : 'Save Changes'}
            </Button>
          )}
        </div>
      </Card.Body>
    </Card>
  );
};

export default AnnouncementForm;
