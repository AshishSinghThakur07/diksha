// client/src/hooks/useStudentList.js
// The loading state machine of the student list:  loading → ready | forbidden | notFound | error   (+ refreshing while the filters change).
//
//   forbidden  the server said this caller may not see students (403) — a plain explanation, never a redirect
//   notFound   a filter names a branch that is not the caller's (404 / 400): shown as "that is not available", with a way to clear it
//   error      network / server failure, with a retry
//
// A response that arrives for filters the user has already moved past is IGNORED (a slow request can never overwrite a newer one), and a response
// for a page the user left is ignored too. The data is exactly what the server returned; nothing is derived or "fixed up" here, and it is kept only in
// memory (never in localStorage, sessionStorage or a cache).

import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError, listStudents } from '../services/studentService';

const INITIAL = { status: 'loading', data: null, error: null };

/** @param {object} params  the API parameters (see studentPresentation.toApiParams) */
export const useStudentList = (params) => {
  const key = JSON.stringify(params);
  const [state, setState] = useState(INITIAL);
  const mounted = useRef(true);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = (latest.current += 1);
    setState((s) => ({ status: s.data ? 'refreshing' : 'loading', data: s.data, error: null }));
    try {
      const data = await listStudents(JSON.parse(key));
      if (mounted.current && id === latest.current) setState({ status: 'ready', data, error: null });
    } catch (e) {
      if (!mounted.current || id !== latest.current) return;
      const info = describeError(e);
      const status = info.kind === 'forbidden' ? 'forbidden' : info.kind === 'notFound' ? 'notFound' : 'error';
      setState({ status, data: null, error: info });
    }
  }, [key]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  return { ...state, reload: load };
};

export default useStudentList;
