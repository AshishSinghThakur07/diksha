// client/src/components/subscription/ActionDialog.jsx
// Confirmation for a subscription action, with an optional note (the "reason", stored in the history). Nothing is sent until
// the person confirms. A refusal from the server is shown INSIDE the dialog so they can read it and decide; the dialog
// never closes on failure.

import React, { useEffect, useId, useState } from 'react';
import { Modal } from '../feedback';
import { Alert } from '../feedback';
import { Button } from '../ui';
import { Textarea } from '../forms';

const MAX_REASON = 500;

/**
 * @param {{
 *   isOpen: boolean, onClose: () => void,
 *   onConfirm: (input: { reason: string }) => Promise<void>,   // throw to keep the dialog open and show `error`
 *   title: string, message: string, confirmText: string,
 *   askReason?: boolean, reasonLabel?: string, dangerous?: boolean,
 *   busy?: boolean, error?: string|null,
 * }} props
 */
export const ActionDialog = ({
  isOpen, onClose, onConfirm, title, message, confirmText,
  askReason = false, reasonLabel = 'Note (optional)', dangerous = false, busy = false, error = null,
}) => {
  const [reason, setReason] = useState('');
  const descId = useId();

  // A fresh dialog every time it opens
  useEffect(() => {
    if (isOpen) setReason('');
  }, [isOpen]);

  const submit = (event) => {
    event.preventDefault();
    if (!busy) onConfirm({ reason: reason.trim() });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !busy && onClose()}
      title={title}
      size="sm"
      describedBy={descId}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={dangerous ? 'danger' : 'primary'} type="submit" form={`${descId}-form`} isLoading={busy}>{confirmText}</Button>
        </>
      }
    >
      <form id={`${descId}-form`} onSubmit={submit} className="space-y-4">
        <p id={descId} className="text-sm leading-relaxed text-slate-600">{message}</p>
        {askReason && (
          <Textarea
            label={reasonLabel}
            rows={3}
            maxLength={MAX_REASON}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            helperText={`${reason.length}/${MAX_REASON}`}
          />
        )}
        {error && <Alert variant="error">{error}</Alert>}
      </form>
    </Modal>
  );
};

export default ActionDialog;
