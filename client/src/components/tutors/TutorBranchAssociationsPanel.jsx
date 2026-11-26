// client/src/components/tutors/TutorBranchAssociationsPanel.jsx
// Shows the branches a tutor is assigned to, and (with tutor.manage_branches) lets the caller assign one of their own branches or remove an
// existing assignment. A tutor may be assigned to several branches at once (ARCHITECTURE.md §4) — this is not a single-choice selector.

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Card } from '../ui';
import { Select } from '../forms';
import { Alert, ConfirmationDialog, useToast } from '../feedback';
import { Badge, EmptyState } from '../data-display';
import { useBranches } from '../../context/BranchContext';
import { assignTutorBranch, removeTutorBranch, describeError } from '../../services/tutorService';

export const TutorBranchAssociationsPanel = ({ tutor, onChanged }) => {
  const toast = useToast();
  const { branches: myBranches } = useBranches();
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [removing, setRemoving] = useState(null); // branch being confirmed for removal

  const canManage = tutor.permissions.manageBranches;
  const candidates = useMemo(() => {
    const assignedIds = new Set((tutor.branches || []).map((b) => b.id));
    return myBranches.filter((b) => !assignedIds.has(b.id));
  }, [myBranches, tutor.branches]);

  const assign = async () => {
    if (!selected) return;
    setBusy(true);
    setError(null);
    try {
      const branches = await assignTutorBranch(tutor.id, selected);
      setSelected('');
      toast.success('Branch assigned.');
      onChanged({ ...tutor, branches });
    } catch (e) {
      const info = describeError(e);
      setError(info.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    setBusy(true);
    try {
      const branches = await removeTutorBranch(tutor.id, removing.id);
      toast.success(`Removed from ${removing.name}.`);
      setRemoving(null);
      onChanged({ ...tutor, branches });
    } catch (e) {
      const info = describeError(e);
      toast.error(info.message);
      setRemoving(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Card.Header><h2 className="text-sm font-semibold text-slate-900">Branch associations</h2></Card.Header>
      <Card.Body className="space-y-4">
        {error && <Alert variant="error" message={error} onClose={() => setError(null)} />}

        {(tutor.branches || []).length === 0 ? (
          <EmptyState headingLevel={3} title="Not assigned to any branch" description="This tutor is not currently assigned to a branch." />
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label="Assigned branches">
            {tutor.branches.map((b) => (
              <li key={b.id}>
                <Badge variant="primary" className="pr-1">
                  <Link to={`/dashboard/branches/${b.id}`} className="hover:underline">{b.name}</Link>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setRemoving(b)}
                      aria-label={`Remove from ${b.name}`}
                      className="ml-1 rounded-full px-1 text-primary-700 hover:bg-primary-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      ×
                    </button>
                  )}
                </Badge>
              </li>
            ))}
          </ul>
        )}

        {canManage && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Select aria-label="Assign to branch" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={candidates.length === 0}>
                <option value="">{candidates.length === 0 ? 'No more branches available' : 'Choose a branch…'}</option>
                {candidates.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </Select>
            </div>
            <Button onClick={assign} disabled={!selected || busy} isLoading={busy} className="sm:w-auto">Assign</Button>
          </div>
        )}
      </Card.Body>

      <ConfirmationDialog
        isOpen={Boolean(removing)}
        onClose={() => !busy && setRemoving(null)}
        onConfirm={confirmRemove}
        isLoading={busy}
        isDangerous
        title="Remove this branch assignment?"
        message={removing ? `This tutor will no longer be assigned to ${removing.name}.` : ''}
        confirmText="Remove"
      />
    </Card>
  );
};

export default TutorBranchAssociationsPanel;
