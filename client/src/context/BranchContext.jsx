// client/src/context/BranchContext.jsx
// The caller's branch context: which branches they may use, which is current, and what their role
// may do. Everything here is a DISPLAY convenience - the server decides and re-checks every request.

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext';
import { describeError, getBranchContext, setActiveBranch } from '../services/branchService';

const BranchContext = createContext(null);

const IDLE = { status: 'idle', data: null, error: null };

export const BranchProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [state, setState] = useState(IDLE);

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, status: prev.data ? 'refreshing' : 'loading', error: null }));
    try {
      const data = await getBranchContext();
      setState({ status: 'ready', data, error: null });
    } catch (error) {
      setState({ status: 'error', data: null, error: describeError(error) });
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) load();
    else setState(IDLE);
  }, [isAuthenticated, load]);

  /** Ask the server to switch; the context is re-read from the server, never assumed. */
  const selectBranch = useCallback(
    async (branchId) => {
      await setActiveBranch(branchId || null);
      await load();
    },
    [load]
  );

  const value = useMemo(() => {
    const data = state.data;
    const branches = data ? data.branches : [];
    const permissions = data ? data.permissions : [];
    return {
      status: state.status,
      loading: state.status === 'loading',
      error: state.error,
      role: data ? data.role : null,
      institute: data ? data.institute : null,
      branches,
      permissions,
      activeBranchId: data ? data.activeBranchId : null,
      activeBranch: data ? branches.find((b) => b.id === data.activeBranchId) || null : null,
      /** Role-level hint for showing/hiding UI. The server still authorizes every request. */
      can: (permission) => permissions.includes(permission),
      selectBranch,
      reload: load,
    };
  }, [state, selectBranch, load]);

  return <BranchContext.Provider value={value}>{children}</BranchContext.Provider>;
};

export const useBranches = () => {
  const context = useContext(BranchContext);
  if (!context) throw new Error('useBranches must be used within a BranchProvider');
  return context;
};

export default BranchContext;
