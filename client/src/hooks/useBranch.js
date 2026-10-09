// client/src/hooks/useBranch.js
// Loads one branch for a detail/edit page and classifies the outcome.
//   status: 'loading' | 'ready' | 'notFound' | 'error'

import { useCallback, useEffect, useState } from 'react';
import { describeError, getBranch } from '../services/branchService';

export const useBranch = (branchId) => {
  const [state, setState] = useState({ status: 'loading', branch: null, error: null });

  const load = useCallback(async () => {
    setState((s) => (s.branch ? s : { status: 'loading', branch: null, error: null }));
    try {
      const branch = await getBranch(branchId);
      setState({ status: 'ready', branch, error: null });
    } catch (e) {
      const info = describeError(e);
      // 400 (malformed id) and 404 (outside your scope / does not exist) look the same to the user
      const missing = info.kind === 'notFound' || info.kind === 'validation';
      setState({ status: missing ? 'notFound' : 'error', branch: null, error: info });
    }
  }, [branchId]);

  useEffect(() => {
    setState({ status: 'loading', branch: null, error: null });
    load();
  }, [load]);

  const setBranch = useCallback((branch) => setState({ status: 'ready', branch, error: null }), []);

  return { ...state, reload: load, setBranch };
};

export default useBranch;
