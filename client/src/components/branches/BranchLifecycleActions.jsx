// client/src/components/branches/BranchLifecycleActions.jsx
// Suspend / archive / activate buttons with a confirmation step. Only actions the server will accept
// (valid transition AND permitted for this caller on this branch) are rendered.

import React, { useState } from 'react';
import { Button } from '../ui';
import { ConfirmationDialog, useToast } from '../feedback';
import { changeBranchStatus, describeError } from '../../services/branchService';
import { LIFECYCLE_ACTIONS, availableActions, resolve } from '../../utils/branchLifecycle';

export const BranchLifecycleActions = ({ branch, onChanged }) => {
  const toast = useToast();
  const [pending, setPending] = useState(null); // action name awaiting confirmation
  const [busy, setBusy] = useState(false);

  const actions = availableActions(branch);
  if (actions.length === 0) return null;

  const rule = pending ? LIFECYCLE_ACTIONS[pending] : null;

  const confirm = async () => {
    setBusy(true);
    try {
      const updated = await changeBranchStatus(branch.id, pending);
      toast.success(rule.done);
      setPending(null);
      onChanged(updated);
    } catch (error) {
      const info = describeError(error);
      toast.error(info.message);
      setPending(null);
      // The branch may have changed under us (STALE_BRANCH) or access may have been revoked: re-read it.
      if (info.kind === 'conflict' || info.kind === 'notFound') onChanged(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {actions.map((action) => {
        const r = LIFECYCLE_ACTIONS[action];
        return (
          <Button key={action} variant={r.variant} size="md" onClick={() => setPending(action)} className="w-full sm:w-auto">
            {resolve(r.label, branch)}
          </Button>
        );
      })}

      <ConfirmationDialog
        isOpen={Boolean(pending)}
        onClose={() => !busy && setPending(null)}
        onConfirm={confirm}
        isLoading={busy}
        isDangerous={Boolean(rule && rule.dangerous)}
        title={rule ? resolve(rule.title, branch) : ''}
        message={rule ? resolve(rule.message, branch) : ''}
        confirmText={rule ? resolve(rule.confirm, branch) : 'Confirm'}
      />
    </>
  );
};

export default BranchLifecycleActions;
