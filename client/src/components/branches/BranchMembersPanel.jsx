// client/src/components/branches/BranchMembersPanel.jsx
// Who is attached to this branch, plus (for institute admins) add / remove.
// Adding sends ONLY a user id: the server derives the membership role from the user's own role,
// so nothing in this UI can grant a role.

import React, { useCallback, useEffect, useState } from 'react';
import { SearchInput } from '../forms';
import { Button, Card } from '../ui';
import { Alert, ConfirmationDialog, useToast } from '../feedback';
import { Avatar, Badge, EmptyState, Skeleton } from '../data-display';
import {
  addBranchMember,
  describeError,
  getBranchMembers,
  getMemberCandidates,
  removeBranchMember,
} from '../../services/branchService';

const ROLE_LABEL = {
  BRANCH_ADMIN: 'Branch admin',
  TUTOR: 'Tutor',
  STUDENT: 'Student',
  PARENT: 'Parent',
};

const MemberRow = ({ member, action }) => (
  <li className="flex items-center gap-3 px-4 py-3 sm:px-5">
    <Avatar name={member.fullName} size="sm" />
    <div className="min-w-0 flex-1">
      <p className="truncate text-sm font-medium text-slate-900">{member.fullName}</p>
      <p className="truncate text-xs text-slate-500">{member.email || 'No email'}</p>
    </div>
    <Badge variant="info" size="sm" className="shrink-0">{ROLE_LABEL[member.role] || member.role}</Badge>
    {action}
  </li>
);

export const BranchMembersPanel = ({ branch }) => {
  const toast = useToast();
  const canManage = branch.permissions.includes('branch.manage_members');

  const [members, setMembers] = useState(null);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState([]);
  const [candidateState, setCandidateState] = useState('idle'); // idle | loading | ready | error
  const [busyId, setBusyId] = useState(null);
  const [toRemove, setToRemove] = useState(null);

  const loadMembers = useCallback(async () => {
    setError(null);
    try {
      setMembers(await getBranchMembers(branch.id));
    } catch (e) {
      setError(describeError(e));
    }
  }, [branch.id]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  // Candidate search (debounced) - only for those who can manage members
  useEffect(() => {
    if (!canManage) return undefined;
    let cancelled = false;
    setCandidateState('loading');
    const timer = setTimeout(async () => {
      try {
        const list = await getMemberCandidates(branch.id, search.trim());
        if (!cancelled) {
          setCandidates(list);
          setCandidateState('ready');
        }
      } catch {
        if (!cancelled) setCandidateState('error');
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [branch.id, canManage, search, members]);

  const add = async (candidate) => {
    setBusyId(candidate.userId);
    try {
      await addBranchMember(branch.id, candidate.userId);
      toast.success(`${candidate.fullName} added to ${branch.name}.`);
      await loadMembers();
    } catch (e) {
      toast.error(describeError(e).message);
    } finally {
      setBusyId(null);
    }
  };

  const remove = async () => {
    const member = toRemove;
    setBusyId(member.userId);
    try {
      await removeBranchMember(branch.id, member.userId);
      toast.success(`${member.fullName} removed from ${branch.name}.`);
      setToRemove(null);
      await loadMembers();
    } catch (e) {
      toast.error(describeError(e).message);
      setToRemove(null);
    } finally {
      setBusyId(null);
    }
  };

  if (error) {
    return (
      <Alert variant="error" title="Could not load members">
        <p>{error.message}</p>
        <Button size="sm" variant="secondary" className="mt-2" onClick={loadMembers}>Try again</Button>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <Card.Header>
          <h2 className="text-sm font-semibold text-slate-900">Members{members ? ` (${members.length})` : ''}</h2>
        </Card.Header>
        {members === null ? (
          <Card.Body className="space-y-3" aria-busy="true" aria-label="Loading members">
            <Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" />
          </Card.Body>
        ) : members.length === 0 ? (
          <Card.Body>
            <EmptyState
              title="No members yet"
              description={canManage ? 'Add a branch administrator or tutor below.' : 'Nobody has been attached to this branch yet.'}
              className="border-0 bg-transparent py-6"
            />
          </Card.Body>
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map((m) => (
              <MemberRow
                key={m.userId}
                member={m}
                action={canManage ? (
                  <Button size="sm" variant="ghost" disabled={busyId === m.userId} onClick={() => setToRemove(m)} aria-label={`Remove ${m.fullName} from this branch`}>
                    Remove
                  </Button>
                ) : null}
              />
            ))}
          </ul>
        )}
      </Card>

      {canManage && (
        <Card>
          <Card.Header>
            <h2 className="text-sm font-semibold text-slate-900">Add a member</h2>
          </Card.Header>
          <Card.Body className="space-y-3">
            <p className="text-xs text-slate-500">
              Branch administrators and tutors of your institute. Their role is taken from their account, not chosen here.
            </p>
            <SearchInput
              aria-label="Search branch administrators and tutors"
              placeholder="Search by name or email"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
            />
            <div aria-live="polite" aria-busy={candidateState === 'loading'}>
              {candidateState === 'error' ? (
                <p className="text-sm text-red-600">Could not search right now. Please try again.</p>
              ) : candidateState === 'loading' && candidates.length === 0 ? (
                <Skeleton className="h-10 w-full" />
              ) : candidates.length === 0 ? (
                <p className="text-sm text-slate-500">{search ? 'No matching people found.' : 'Everyone eligible is already a member.'}</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                  {candidates.map((c) => (
                    <MemberRow
                      key={c.userId}
                      member={c}
                      action={
                        <Button size="sm" variant="outline" isLoading={busyId === c.userId} disabled={busyId !== null} onClick={() => add(c)} aria-label={`Add ${c.fullName} to this branch`}>
                          Add
                        </Button>
                      }
                    />
                  ))}
                </ul>
              )}
            </div>
          </Card.Body>
        </Card>
      )}

      <ConfirmationDialog
        isOpen={Boolean(toRemove)}
        onClose={() => busyId === null && setToRemove(null)}
        onConfirm={remove}
        isLoading={busyId !== null && Boolean(toRemove)}
        isDangerous
        title="Remove from branch?"
        message={toRemove ? `${toRemove.fullName} will lose access to ${branch.name}. They stay in your institute.` : ''}
        confirmText="Remove"
      />
    </div>
  );
};

export default BranchMembersPanel;
