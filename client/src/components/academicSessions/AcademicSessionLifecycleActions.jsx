// client/src/components/academicSessions/AcademicSessionLifecycleActions.jsx
// Activate / mark completed / archive buttons (status lifecycle) plus a separate "Set as current" action,
// each with a confirmation step. Only actions the server will accept (valid transition AND permitted for
// this caller) are rendered. Mirrors components/branches/BranchLifecycleActions.jsx.

import React, { useState } from 'react';
import { Button } from '../ui';
import { ConfirmationDialog, useToast } from '../feedback';
import { changeAcademicSessionStatus, setCurrentAcademicSession, describeError } from '../../services/academicSessionService';
import { LIFECYCLE_ACTIONS, availableActions, canSetCurrent, resolve } from '../../utils/academicSessionLifecycle';

export const AcademicSessionLifecycleActions = ({ session, onChanged }) => {
  const toast = useToast();
  const [pending, setPending] = useState(null); // 'statusAction:<name>' | 'setCurrent' | null
  const [busy, setBusy] = useState(false);

  const statusActions = availableActions(session);
  const offerSetCurrent = canSetCurrent(session);
  if (statusActions.length === 0 && !offerSetCurrent) return null;

  const [kind, name] = pending ? pending.split(':') : [null, null];
  const rule = kind === 'statusAction' ? LIFECYCLE_ACTIONS[name] : null;

  const run = async () => {
    setBusy(true);
    try {
      let updated;
      if (kind === 'setCurrent') {
        updated = await setCurrentAcademicSession(session.id);
        toast.success('This session is now current.');
      } else {
        updated = await changeAcademicSessionStatus(session.id, rule.toStatus);
        toast.success(rule.done);
      }
      setPending(null);
      onChanged(updated);
    } catch (error) {
      const info = describeError(error);
      toast.error(info.message);
      setPending(null);
      // The session may have changed under us (STALE_SESSION / NOT_ACTIVE / CURRENT_SESSION_CONFLICT) or
      // access may have been revoked: re-read it rather than trust the stale local copy.
      if (info.kind === 'conflict' || info.kind === 'notFound') onChanged(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {statusActions.map((action) => {
        const r = LIFECYCLE_ACTIONS[action];
        return (
          <Button key={action} variant={r.variant} size="md" onClick={() => setPending(`statusAction:${action}`)} className="w-full sm:w-auto">
            {resolve(r.label, session)}
          </Button>
        );
      })}
      {offerSetCurrent && (
        <Button variant="primary" size="md" onClick={() => setPending('setCurrent')} className="w-full sm:w-auto">
          Set as current
        </Button>
      )}

      <ConfirmationDialog
        isOpen={Boolean(pending)}
        onClose={() => !busy && setPending(null)}
        onConfirm={run}
        isLoading={busy}
        isDangerous={Boolean(rule && rule.dangerous)}
        title={kind === 'setCurrent' ? 'Set as the current session?' : rule ? resolve(rule.title, session) : ''}
        message={
          kind === 'setCurrent'
            ? `“${session.name}” will become the institute's current session. The previously current session (if any) will stop being current.`
            : rule ? resolve(rule.message, session) : ''
        }
        confirmText={kind === 'setCurrent' ? 'Set as current' : rule ? resolve(rule.confirm, session) : 'Confirm'}
      />
    </>
  );
};

export default AcademicSessionLifecycleActions;
