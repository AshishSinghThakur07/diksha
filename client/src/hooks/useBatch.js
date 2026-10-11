// client/src/hooks/useBatch.js
// Loads one batch for a detail/edit page and classifies the outcome.
//   status: 'loading' | 'ready' | 'notFound' | 'error'

import { useCallback, useEffect, useState } from 'react';
import { describeError, getBatch } from '../services/batchService';

export const useBatch = (batchId) => {
  const [state, setState] = useState({ status: 'loading', batch: null, error: null });

  const load = useCallback(async () => {
    setState((s) => (s.batch ? s : { status: 'loading', batch: null, error: null }));
    try {
      const batch = await getBatch(batchId);
      setState({ status: 'ready', batch, error: null });
    } catch (e) {
      const info = describeError(e);
      // 400 (malformed id) and 404 (outside your scope / does not exist) look the same to the user
      const missing = info.kind === 'notFound' || info.kind === 'validation';
      setState({ status: missing ? 'notFound' : 'error', batch: null, error: info });
    }
  }, [batchId]);

  useEffect(() => {
    setState({ status: 'loading', batch: null, error: null });
    load();
  }, [load]);

  const setBatch = useCallback((batch) => setState({ status: 'ready', batch, error: null }), []);

  return { ...state, reload: load, setBatch };
};

export default useBatch;
