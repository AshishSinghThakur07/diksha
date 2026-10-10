// client/src/hooks/useDashboard.js
// The loading state machine every dashboard page shares:  loading → ready | forbidden | notFound | error   (+ refreshing on reload).
//
//   forbidden  the server said this dashboard is not for this caller (403) — shown as a "not for you" state, never auto-redirected,
//              which is what keeps role-aware routing free of redirect loops
//   notFound   a branch outside the caller's scope or a missing institute (404) — indistinguishable by design — or a malformed
//              branch id in the link (400)
//   error      network / server failure, with a retry
//
// The data is exactly what the server returned; nothing is derived or "fixed up" here.

import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError } from '../utils/describeError';

const INITIAL = { status: 'loading', data: null, error: null };

/**
 * @param {() => Promise<object>} fetcher  must be stable between renders (wrap with useCallback)
 */
export const useDashboard = (fetcher) => {
  const [state, setState] = useState(INITIAL);
  const mounted = useRef(true);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = (requestId.current += 1);
    setState((s) => ({ status: s.data ? 'refreshing' : 'loading', data: s.data, error: null }));
    try {
      const data = await fetcher();
      if (mounted.current && id === requestId.current) setState({ status: 'ready', data, error: null });
    } catch (e) {
      if (!mounted.current || id !== requestId.current) return;
      const info = describeError(e);
      // 400 can only come from a malformed ?branch= (the one input a dashboard takes): that link is not valid, which reads the same as
      // "not found" — a form-style "check the highlighted fields" message, or a retry, would help nobody
      const status = info.kind === 'forbidden' ? 'forbidden' : info.kind === 'notFound' || info.kind === 'validation' ? 'notFound' : 'error';
      setState({ status, data: null, error: info });
    }
  }, [fetcher]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false; // a late response for a page the user left is ignored
    };
  }, [load]);

  return { ...state, reload: load };
};

export default useDashboard;
