// client/src/components/students/StudentLifecycleActions.jsx
// "Change status" and "Archive" with a confirmation step that says what will happen.
//
// Only moves the server's table allows are offered, and only to a caller the student's own permissions hint says may make them — a convenience: the
// server re-checks the permission on the student's branch, the branch's status, the transition and (when a student returns) the plan's capacity.
// Nothing is preselected: changing a status always takes an explicit choice. The consequences of the chosen move (does an enrollment end? is a plan
// place freed or needed?) are written out before the person confirms. The optional reason is kept for the institute's own records; the dialog asks
// that it carry no sensitive details.
//
// Double submission is impossible (the buttons are disabled while saving). If the record changed under the user (409) or is no longer theirs (404)
// the page re-reads it instead of guessing. Nothing is stored in the browser.

import React, { useId, useRef, useState } from 'react';
import { Button } from '../ui';
import { Radio, Textarea } from '../forms';
import { Alert, Modal, useToast } from '../feedback';
import { PlanLimitNotice } from '../subscription';
import { useSubscription } from '../../context/SubscriptionContext';
import { isPlanGate } from '../../utils/subscriptionPresentation';
import { archiveStudent, changeStudentStatus, describeError } from '../../services/studentService';
import { ARCHIVE_COPY, REASON_MAX, availableMoves, canArchive, describeMove } from '../../utils/studentLifecycle';
import { statusMeta } from '../../utils/studentPresentation';

const REASON_HELP = 'Optional. Kept in the student’s record for your institute. Please do not write medical, financial or other sensitive details.';

const CancelButton = ({ onClick, disabled }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50"
  >
    Cancel
  </button>
);

/** What a failed request means for the dialog: stay open and explain, or close and let the page re-read the record. */
const handleFailure = (error, { toast, setProblem, onClose, onChanged }) => {
  const info = describeError(error);
  // The record moved under us (409), or access to it is gone (404/403): the page shows the truth instead of the dialog guessing.
  const planGate = isPlanGate(info.code);
  if ((info.kind === 'conflict' && !planGate) || info.kind === 'notFound') {
    toast.error(info.message);
    onClose();
    onChanged(null);
    return;
  }
  setProblem(info);
};

const Problem = ({ problem, canManagePlan, innerRef }) => {
  if (!problem) return null;
  return (
    <div ref={innerRef} tabIndex={-1} className="focus:outline-none">
      {isPlanGate(problem.code)
        ? <PlanLimitNotice error={problem} canManage={canManagePlan} />
        : <Alert variant="error" title={problem.kind === 'network' ? 'Connection problem' : 'Could not save'} message={problem.message} />}
    </div>
  );
};

// ─── change status ────────────────────────────────────────────────────────────
const StatusDialog = ({ student, onClose, onChanged }) => {
  const toast = useToast();
  const plan = useSubscription();
  const moves = availableMoves(student);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [chooseError, setChooseError] = useState('');
  const problemRef = useRef(null);
  const groupId = useId();
  const effectId = useId();

  const move = target ? describeMove(student.status, target) : null;

  const close = () => {
    if (!busy) onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!target) {
      setChooseError('Choose the new status.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const updated = await changeStudentStatus(student.id, target, reason.trim());
      toast.success(move.done);
      onClose();
      onChanged(updated);
      plan.reload(); // the plan's usage moved when an enrollment ended or reopened
    } catch (error) {
      handleFailure(error, { toast, setProblem, onClose, onChanged });
      requestAnimationFrame(() => problemRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      title="Change status"
      size="md"
      describedBy={effectId}
      closeOnBackdrop={!busy}
      closeOnEsc={!busy}
      footer={
        <>
          <CancelButton onClick={close} disabled={busy} />
          <Button type="submit" form={`${groupId}-form`} isLoading={busy} variant={move && move.dangerous ? 'danger' : 'primary'} className="min-h-[44px]">
            {move ? move.confirm : 'Change status'}
          </Button>
        </>
      }
    >
      <form id={`${groupId}-form`} onSubmit={submit} noValidate className="space-y-4">
        <p className="text-sm text-slate-700">
          <span className="font-medium text-slate-900">{student.fullName}</span> is currently <span className="font-medium">{statusMeta(student.status).label.toLowerCase()}</span>.
        </p>

        <Problem problem={problem} canManagePlan={plan.can('subscription.read')} innerRef={problemRef} />

        <fieldset disabled={busy} className="min-w-0 space-y-3" aria-describedby={chooseError ? `${groupId}-error` : undefined}>
          <legend className="text-sm font-medium text-slate-900">New status</legend>
          {moves.map((to) => (
            <Radio
              key={to}
              name={`${groupId}-status`}
              value={to}
              checked={target === to}
              onChange={() => {
                setTarget(to);
                setChooseError('');
              }}
              label={describeMove(student.status, to).option}
            />
          ))}
          {chooseError && <p id={`${groupId}-error`} className="text-xs font-medium text-red-600" role="alert">{chooseError}</p>}
        </fieldset>

        <p id={effectId} className="min-h-[1.25rem] rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700" aria-live="polite">
          {move ? move.effect : 'Choose a status to see what it does.'}
        </p>

        <Textarea
          label="Reason"
          rows={2}
          maxLength={REASON_MAX}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          helperText={REASON_HELP}
          disabled={busy}
        />
      </form>
    </Modal>
  );
};

// ─── archive ──────────────────────────────────────────────────────────────────
const ArchiveDialog = ({ student, onClose, onChanged }) => {
  const toast = useToast();
  const plan = useSubscription();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const problemRef = useRef(null);
  const formId = useId();
  const effectId = useId();

  const close = () => {
    if (!busy) onClose();
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const updated = await archiveStudent(student.id, reason.trim());
      toast.success(ARCHIVE_COPY.done);
      onClose();
      onChanged(updated);
    } catch (error) {
      handleFailure(error, { toast, setProblem, onClose, onChanged });
      requestAnimationFrame(() => problemRef.current?.focus());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={close}
      title={ARCHIVE_COPY.title}
      size="md"
      describedBy={effectId}
      closeOnBackdrop={!busy}
      closeOnEsc={!busy}
      footer={
        <>
          <CancelButton onClick={close} disabled={busy} />
          <Button type="submit" form={formId} isLoading={busy} variant="danger" className="min-h-[44px]">{ARCHIVE_COPY.confirm}</Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="space-y-4">
        <p id={effectId} className="text-sm text-slate-700">
          <span className="font-medium text-slate-900">{student.fullName}</span> ({student.admissionNumber}). {ARCHIVE_COPY.effect}
        </p>
        <Problem problem={problem} canManagePlan={plan.can('subscription.read')} innerRef={problemRef} />
        <Textarea label="Reason" rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} helperText={REASON_HELP} disabled={busy} />
      </form>
    </Modal>
  );
};

// ─── the buttons ──────────────────────────────────────────────────────────────
/**
 * @param {{ student: object, onChanged: (student: object|null) => void }} props
 *   onChanged: called with the updated student, or with null when the record moved under the user and must be re-read
 */
export const StudentLifecycleActions = ({ student, onChanged }) => {
  const [dialog, setDialog] = useState(null); // 'status' | 'archive'

  const canChangeStatus = availableMoves(student).length > 0;
  const archivable = canArchive(student);
  if (!canChangeStatus && !archivable) return null;

  return (
    <>
      {canChangeStatus && <Button variant="secondary" className="min-h-[44px] w-full sm:w-auto" onClick={() => setDialog('status')}>Change status</Button>}
      {archivable && <Button variant="secondary" className="min-h-[44px] w-full sm:w-auto" onClick={() => setDialog('archive')}>Archive</Button>}

      {dialog === 'status' && <StatusDialog student={student} onClose={() => setDialog(null)} onChanged={onChanged} />}
      {dialog === 'archive' && <ArchiveDialog student={student} onClose={() => setDialog(null)} onChanged={onChanged} />}
    </>
  );
};

export default StudentLifecycleActions;
