// client/src/components/community/ReportDialog.jsx
import React, { useEffect, useState } from 'react';
import { Flag } from 'lucide-react';
import { Button } from '../ui';
import { Select } from '../forms';
import { Alert, Modal } from '../feedback';
import { REPORT_REASON_OPTIONS } from '../../utils/communityPresentation';
import { describeError, submitReport } from '../../services/communityService';

export const ReportDialog = ({
  communityId,
  target = null,
  isOpen = false,
  onClose,
  onSubmitted,
}) => {
  const [reason, setReason] = useState('spam');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setReason('spam');
      setDescription('');
      setErrorMsg('');
    }
  }, [isOpen, target]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!target || !communityId) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      await submitReport(communityId, {
        targetType: target.targetType,
        targetId: target.targetId,
        reason,
        description: description.trim(),
      });
      onSubmitted?.();
      onClose?.();
    } catch (err) {
      setErrorMsg(describeError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !submitting && onClose?.()}
      title={`Report ${target?.targetType === 'comment' ? 'Comment' : 'Discussion Post'}`}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMsg && (
          <Alert variant="error" title="Could not submit report">
            {errorMsg}
          </Alert>
        )}

        {target?.preview && (
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 line-clamp-3">
            &ldquo;{target.preview}&rdquo;
          </div>
        )}

        <Select
          label="Report Reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          options={REPORT_REASON_OPTIONS}
        />

        <div className="space-y-1">
          <label htmlFor="report-description" className="block text-sm font-medium text-slate-700">
            Additional Context (Optional)
          </label>
          <textarea
            id="report-description"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Share brief context to help the batch teacher or administrator review..."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
          <Button type="button" size="sm" variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" size="sm" variant="primary" disabled={submitting}>
            <Flag className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
            {submitting ? 'Submitting...' : 'Submit Report'}
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default ReportDialog;
