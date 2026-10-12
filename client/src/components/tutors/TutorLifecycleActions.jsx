// client/src/components/tutors/TutorLifecycleActions.jsx
// Status-change / archive buttons with a confirmation step. Only actions the server will accept (a valid transition AND permitted for this
// caller) are rendered — the permission hints come from the tutor DTO itself (tutor.permissions), never guessed on the client.

import React, { useState } from 'react';
import { Button } from '../ui';
import { ConfirmationDialog, useToast } from '../feedback';
import { changeTutorStatus, archiveTutor, describeError } from '../../services/tutorService';

// from → the actions offered, each a status target (or 'archive')
const AVAILABLE = {
  active:    ['inactive', 'suspended', 'archive'],
  inactive:  ['active', 'suspended', 'archive'],
  suspended: ['active', 'inactive', 'archive'],
  archived:  ['active'],
};

const RULES = {
  active:    { label: 'Reinstate', variant: 'primary', title: 'Reinstate this tutor?', message: 'This tutor will become active again and will count against your plan.', confirm: 'Reinstate', done: 'Tutor reinstated.' },
  inactive:  { label: 'Mark inactive', variant: 'secondary', title: 'Mark this tutor inactive?', message: 'The tutor stays on record but is marked as not currently engaged.', confirm: 'Mark inactive', done: 'Tutor marked inactive.' },
  suspended: { label: 'Suspend', variant: 'secondary', title: 'Suspend this tutor?', message: 'The tutor stays on record but their engagement is marked restricted.', confirm: 'Suspend', done: 'Tutor suspended.' },
  archive:   { label: 'Archive', variant: 'danger', title: 'Archive this tutor?', message: 'This tutor record will become read-only and will stop counting against your plan. This cannot be undone from here.', confirm: 'Archive', done: 'Tutor archived.', dangerous: true },
};

/** When the tutor is "active" the "active" action never applies to itself; reinstating from archived targets "active" specifically. */
const isReinstateLabel = (tutor, action) => tutor.status === 'archived' && action === 'active';

export const TutorLifecycleActions = ({ tutor, onChanged }) => {
  const toast = useToast();
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);

  const candidates = AVAILABLE[tutor.status] || [];
  const actions = candidates.filter((a) => (a === 'archive' ? tutor.permissions.archive : tutor.permissions.manageStatus));
  if (actions.length === 0) return null;

  const rule = pending ? RULES[pending] : null;

  const confirm = async () => {
    setBusy(true);
    try {
      const updated = pending === 'archive' ? await archiveTutor(tutor.id) : await changeTutorStatus(tutor.id, pending);
      toast.success(rule.done);
      setPending(null);
      onChanged(updated);
    } catch (error) {
      const info = describeError(error);
      toast.error(info.message);
      setPending(null);
      if (info.kind === 'conflict' || info.kind === 'notFound') onChanged(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {actions.map((action) => {
        const r = RULES[action];
        return (
          <Button key={action} variant={r.variant} size="md" onClick={() => setPending(action)} className="w-full sm:w-auto">
            {isReinstateLabel(tutor, action) ? 'Reinstate' : r.label}
          </Button>
        );
      })}

      <ConfirmationDialog
        isOpen={Boolean(pending)}
        onClose={() => !busy && setPending(null)}
        onConfirm={confirm}
        isLoading={busy}
        isDangerous={Boolean(rule && rule.dangerous)}
        title={rule ? rule.title : ''}
        message={rule ? rule.message : ''}
        confirmText={rule ? rule.confirm : 'Confirm'}
      />
    </>
  );
};

export default TutorLifecycleActions;
