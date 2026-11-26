// client/src/components/batches/BatchRosterPanel.jsx
// Enroll/remove students and assign/remove tutors on a batch's own page.
//
// There is no student or tutor directory in the client yet (Module 09/11 have no client-side picker UI), so each
// roster is managed by id: staff type or paste the id, and the server's own answer (name, or a clear error) is the
// confirmation — no separate "preview" round-trip is needed because a successful add already returns the resolved
// name in the same response.

import React, { useState } from 'react';
import { Input } from '../forms';
import { Button } from '../ui';
import { Alert, ConfirmationDialog } from '../feedback';
import { EmptyState } from '../data-display';
import {
  enrollStudent, removeStudentFromBatch, assignTutor, removeTutorFromBatch, describeError,
} from '../../services/batchService';

const dated = (iso) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const RosterRow = ({ entry, onRemove, removing, canManage }) => (
  <li className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2">
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-slate-900">{entry.name || <span className="font-mono text-slate-500">{entry.id}</span>}</p>
      <p className="text-xs text-slate-500">Added {dated(entry.enrolledAt || entry.assignedAt)}</p>
    </div>
    {canManage && (
      <Button size="sm" variant="secondary" isLoading={removing} onClick={onRemove} className="shrink-0">Remove</Button>
    )}
  </li>
);

/**
 * @param {{
 *   batch: object, canManage: boolean,
 *   kind: 'students'|'tutors',
 *   onChanged: (batch: object) => void,
 * }} props
 */
export const BatchRosterPanel = ({ batch, canManage, kind, onChanged }) => {
  const isStudents = kind === 'students';
  const entries = batch[kind] || [];
  const [idValue, setIdValue] = useState('');
  const [adding, setAdding] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const [error, setError] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(null); // id or null

  const label = isStudents ? 'student' : 'tutor';
  const capacityNote = isStudents && batch.capacity !== null ? `${batch.seatsUsed} of ${batch.capacity} seats used` : null;
  const full = isStudents && batch.seatsLeft === 0;

  const handleAdd = async (event) => {
    event.preventDefault();
    if (!idValue.trim()) return;
    setAdding(true);
    setError(null);
    try {
      const updated = isStudents ? await enrollStudent(batch.id, idValue.trim()) : await assignTutor(batch.id, idValue.trim());
      setIdValue('');
      onChanged(updated);
    } catch (e) {
      setError(describeError(e).message);
    } finally {
      setAdding(false);
    }
  };

  const handleRemove = async (id) => {
    setRemovingId(id);
    setError(null);
    try {
      const updated = isStudents ? await removeStudentFromBatch(batch.id, id) : await removeTutorFromBatch(batch.id, id);
      onChanged(updated);
    } catch (e) {
      setError(describeError(e).message);
    } finally {
      setRemovingId(null);
      setConfirmRemove(null);
    }
  };

  return (
    <div className="space-y-4">
      {capacityNote && <p className="text-sm text-slate-600" role="status">{capacityNote}</p>}
      {error && <Alert variant="error" message={error} onClose={() => setError(null)} />}

      {canManage && (
        <form onSubmit={handleAdd} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label={`${isStudents ? 'Student' : 'Tutor'} id`}
              placeholder={`Paste the ${label}'s id`}
              value={idValue}
              onChange={(e) => setIdValue(e.target.value)}
              disabled={full}
              helperText={full ? 'This batch is at capacity.' : undefined}
            />
          </div>
          <Button type="submit" isLoading={adding} disabled={full || !idValue.trim()} className="shrink-0">
            Add {label}
          </Button>
        </form>
      )}

      {entries.length === 0 ? (
        <EmptyState title={`No ${label}s yet`} description={canManage ? `Add a ${label} using their id above.` : `No ${label}s have been added to this batch.`} />
      ) : (
        <ul className="space-y-2">
          {entries.map((entry) => (
            <RosterRow
              key={entry.id}
              entry={entry}
              canManage={canManage}
              removing={removingId === entry.id}
              onRemove={() => setConfirmRemove(entry.id)}
            />
          ))}
        </ul>
      )}

      <ConfirmationDialog
        isOpen={Boolean(confirmRemove)}
        onClose={() => setConfirmRemove(null)}
        onConfirm={() => handleRemove(confirmRemove)}
        title={`Remove this ${label}?`}
        message={`They will no longer be part of this batch. You can add them back later.`}
        confirmText="Remove"
        cancelText="Keep"
        isDangerous
      />
    </div>
  );
};

export default BatchRosterPanel;
