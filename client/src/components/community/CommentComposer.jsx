// client/src/components/community/CommentComposer.jsx
import React, { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '../ui';
import { generateIdempotencyKey } from '../../utils/communityPresentation';

export const CommentComposer = ({
  initialValue = '',
  placeholder = 'Write a comment...',
  submitLabel = 'Post Comment',
  onSubmit,
  onCancel,
  saving = false,
  errorMessage = '',
  compact = false,
}) => {
  const [content, setContent] = useState(initialValue);
  const [localError, setLocalError] = useState('');
  const [requestKey, setRequestKey] = useState(() => generateIdempotencyKey('cmt'));

  useEffect(() => {
    setContent(initialValue);
    setLocalError('');
    setRequestKey(generateIdempotencyKey('cmt'));
  }, [initialValue]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError('');
    const trimmed = content.trim();
    if (!trimmed) {
      setLocalError('Comment cannot be empty.');
      return;
    }

    const ok = await onSubmit?.({ content: trimmed, clientRequestId: requestKey });
    if (ok && !initialValue) {
      setContent('');
      setRequestKey(generateIdempotencyKey('cmt'));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <textarea
        rows={compact ? 2 : 3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder={placeholder}
        disabled={saving}
        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
      />
      {(localError || errorMessage) && (
        <p className="text-xs font-medium text-rose-600" role="alert">
          {localError || errorMessage}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" variant="primary" disabled={saving}>
          <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          {saving ? 'Sending...' : submitLabel}
        </Button>
      </div>
    </form>
  );
};

export default CommentComposer;
