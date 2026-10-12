// client/src/hooks/useAcademicSession.js
// Loads one academic session for a detail/edit page and classifies the outcome. Mirrors hooks/useBranch.js.
//   status: 'loading' | 'ready' | 'notFound' | 'error'

import { useCallback, useEffect, useState } from 'react';
import { describeError, getAcademicSession } from '../services/academicSessionService';

export const useAcademicSession = (sessionId) => {
  const [state, setState] = useState({ status: 'loading', session: null, error: null });

  const load = useCallback(async () => {
    setState((s) => (s.session ? s : { status: 'loading', session: null, error: null }));
    try {
      const session = await getAcademicSession(sessionId);
      setState({ status: 'ready', session, error: null });
    } catch (e) {
      const info = describeError(e);
      // 400 (malformed id) and 404 (outside your scope / does not exist) look the same to the user
      const missing = info.kind === 'notFound' || info.kind === 'validation';
      setState({ status: missing ? 'notFound' : 'error', session: null, error: info });
    }
  }, [sessionId]);

  useEffect(() => {
    setState({ status: 'loading', session: null, error: null });
    load();
  }, [load]);

  const setSession = useCallback((session) => setState({ status: 'ready', session, error: null }), []);

  return { ...state, reload: load, setSession };
};

export default useAcademicSession;
