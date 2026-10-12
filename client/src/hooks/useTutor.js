// client/src/hooks/useTutor.js
// Loads one tutor for a detail/edit page and classifies the outcome.
//   status: 'loading' | 'ready' | 'notFound' | 'error'

import { useCallback, useEffect, useState } from 'react';
import { describeError, getTutor } from '../services/tutorService';

export const useTutor = (tutorId) => {
  const [state, setState] = useState({ status: 'loading', tutor: null, error: null });

  const load = useCallback(async () => {
    setState((s) => (s.tutor ? s : { status: 'loading', tutor: null, error: null }));
    try {
      const tutor = await getTutor(tutorId);
      setState({ status: 'ready', tutor, error: null });
    } catch (e) {
      const info = describeError(e);
      // 400 (malformed id) and 404 (outside your scope / does not exist) look the same to the user
      const missing = info.kind === 'notFound' || info.kind === 'validation';
      setState({ status: missing ? 'notFound' : 'error', tutor: null, error: info });
    }
  }, [tutorId]);

  useEffect(() => {
    setState({ status: 'loading', tutor: null, error: null });
    load();
  }, [load]);

  const setTutor = useCallback((tutor) => setState({ status: 'ready', tutor, error: null }), []);

  return { ...state, reload: load, setTutor };
};

export default useTutor;
