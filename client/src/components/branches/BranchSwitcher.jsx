// client/src/components/branches/BranchSwitcher.jsx
// Lets the user pick the current branch. Only branches the server returned for THIS user are listed;
// choosing one asks the server, which re-validates access (the selection is a hint, not a credential).
// A native <select>: keyboard, screen-reader and mobile friendly with no extra code.

import React, { useId, useState } from 'react';
import { useBranches } from '../../context/BranchContext';
import { useToast } from '../feedback';
import { describeError } from '../../services/branchService';

const LABEL_CLASSES =
  'block w-full max-w-[14rem] sm:max-w-[16rem] truncate min-h-[40px] rounded-lg border border-slate-300 bg-white py-2 pl-2.5 pr-8 text-xs sm:text-sm font-medium text-slate-800 ' +
  'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60';

export const BranchSwitcher = ({ className = '' }) => {
  const id = useId();
  const toast = useToast();
  const { branches, activeBranchId, can, selectBranch, loading } = useBranches();
  const [busy, setBusy] = useState(false);

  const instituteWide = can('branch.create'); // institute / platform admins manage all branches
  const options = instituteWide ? branches : branches.filter((b) => b.status === 'active');

  if (loading || options.length === 0) return null;

  // A single branch and nothing to choose between: just show where you are.
  if (!instituteWide && options.length === 1) {
    return (
      <p className={`text-xs sm:text-sm font-medium text-slate-600 truncate max-w-[10rem] sm:max-w-[16rem] ${className}`} title={options[0].name}>
        <span className="sr-only">Branch: </span>
        {options[0].name}
      </p>
    );
  }

  const onChange = async (event) => {
    setBusy(true);
    try {
      await selectBranch(event.target.value || null);
    } catch (error) {
      toast.error(describeError(error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <label htmlFor={id} className="sr-only">
        Active branch
      </label>
      <select id={id} value={activeBranchId || ''} onChange={onChange} disabled={busy} className={`${LABEL_CLASSES} appearance-none`}>
        {instituteWide && <option value="">All branches</option>}
        {options.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
            {b.status !== 'active' ? ` (${b.status})` : ''}
          </option>
        ))}
      </select>
      <svg className="pointer-events-none absolute right-2 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );
};

export default BranchSwitcher;
