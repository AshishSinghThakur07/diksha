// client/src/components/community/CommunityPostEditor.jsx
import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { Button, Card } from '../ui';
import { Input, Select } from '../forms';
import { Alert } from '../feedback';
import AttachmentUploader from '../announcements/AttachmentUploader';
import { generateIdempotencyKey } from '../../utils/communityPresentation';

const initialState = (editing, postTypes) => ({
  title: editing?.title || '',
  content: editing?.content || '',
  postType: editing?.postType || postTypes[0] || 'General Discussion',
  isPinned: Boolean(editing?.isPinned),
});

export const CommunityPostEditor = ({
  editing = null,
  postTypes = [],
  canPin = false,
  canAttach = true,
  onSubmit,
  onDeleteAttachment,
  onCancel,
  saving = false,
  errorState = null,
}) => {
  const effectiveTypes = postTypes.length
    ? postTypes
    : ['General Discussion', 'Academic Question', 'Study Resource', 'Doubt', 'Assignment Discussion', 'Important Update'];

  const [form, setForm] = useState(() => initialState(editing, effectiveTypes));
  const [queuedFiles, setQueuedFiles] = useState([]);
  const [clientErrors, setClientErrors] = useState({});
  const [requestKey, setRequestKey] = useState(() => generateIdempotencyKey('post'));

  useEffect(() => {
    setForm(initialState(editing, effectiveTypes));
    setQueuedFiles([]);
    setClientErrors({});
    setRequestKey(generateIdempotencyKey('post'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  const fieldErrors = { ...(errorState?.fieldErrors || {}), ...clientErrors };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!form.content.trim()) errs.content = 'Post content cannot be empty.';
    setClientErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const payload = {
      title: form.title.trim(),
      content: form.content.trim(),
      postType: form.postType,
    };

    if (!editing) {
      payload.clientRequestId = requestKey;
      if (canPin && form.isPinned) payload.isPinned = true;
    } else if (editing.updatedAt) {
      payload.expectedUpdatedAt = editing.updatedAt;
    }

    const ok = await onSubmit?.({ payload, queuedFiles });
    if (ok && !editing) {
      setForm(initialState(null, effectiveTypes));
      setQueuedFiles([]);
      setRequestKey(generateIdempotencyKey('post'));
    }
  };

  return (
    <Card>
      <Card.Header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            {editing ? 'Edit Discussion Post' : 'Start a Batch Discussion'}
          </h3>
          <p className="text-xs text-slate-500">
            Share questions, study notes, or doubts with batch peers and teachers
          </p>
        </div>
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </Card.Header>

      <Card.Body>
        <form onSubmit={handleSubmit} className="space-y-4">
          {errorState?.message && (
            <Alert variant="error" title="Could not save post">
              {errorState.message}
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <Input
                label="Topic Heading (Optional)"
                value={form.title}
                onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="e.g., Doubt in Rotational Mechanics Q.14"
                error={fieldErrors.title}
              />
            </div>

            <Select
              label="Post Category"
              value={form.postType}
              onChange={(e) => setForm((p) => ({ ...p, postType: e.target.value }))}
              options={effectiveTypes.map((pt) => ({ value: pt, label: pt }))}
              error={fieldErrors.postType}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="community-post-content" className="block text-sm font-medium text-slate-700">
              Discussion Content *
            </label>
            <textarea
              id="community-post-content"
              rows={4}
              value={form.content}
              onChange={(e) => setForm((p) => ({ ...p, content: e.target.value }))}
              placeholder="Write your question, explanation, or notes..."
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
            {fieldErrors.content && <p className="text-xs text-rose-600">{fieldErrors.content}</p>}
          </div>

          {!editing && canPin && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.isPinned}
                onChange={(e) => setForm((p) => ({ ...p, isPinned: e.target.checked }))}
                className="rounded border-slate-300 text-primary-600 focus:ring-primary-500"
              />
              Pin this post to top of the batch feed
            </label>
          )}

          {canAttach && (
            <AttachmentUploader
              existingAttachments={editing?.attachments || []}
              queuedFiles={queuedFiles}
              onQueueFilesChange={setQueuedFiles}
              onDeleteExistingAttachment={onDeleteAttachment}
              disabled={saving}
              maxFiles={5}
              scopeLabel="post"
            />
          )}

          <div className="flex justify-end gap-2">
            {onCancel && (
              <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={onCancel}>
                Cancel
              </Button>
            )}
            <Button type="submit" size="sm" variant="primary" disabled={saving}>
              <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Publish Post'}
            </Button>
          </div>
        </form>
      </Card.Body>
    </Card>
  );
};

export default CommunityPostEditor;
