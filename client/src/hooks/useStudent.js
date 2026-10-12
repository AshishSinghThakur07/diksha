// client/src/hooks/useStudent.js
// Loads one student for the profile / edit pages and classifies the outcome.
//   status: 'loading' | 'ready' | 'notFound' | 'forbidden' | 'error'
//
// An id that is not a 24-hex id never reaches the server (it is "not found" straight away). A response for a student the user has already left is
// IGNORED, so a slow request can never show one student's record on another's page. The record is held in memory only — never in localStorage,
// sessionStorage or a cache — and is dropped when the id changes.

import { useCallback, useEffect, useRef, useState } from 'react';
import { describeError, getStudent } from '../services/studentService';
import { studentPath } from '../utils/studentPresentation';

const LOADING = { status: 'loading', student: null, error: null };

export const useStudent = (studentId) => {
  const [state, setState] = useState(LOADING);
  const latest = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const id = (latest.current += 1);
    if (!studentPath(studentId)) {
      setState({ status: 'notFound', student: null, error: null });
      return;
    }
    try {
      const student = await getStudent(studentId);
      if (mounted.current && id === latest.current) setState({ status: 'ready', student, error: null });
    } catch (e) {
      if (!mounted.current || id !== latest.current) return;
      const info = describeError(e);
      // 400 (malformed id) and 404 (another institute, or outside your branches, or gone) look the same to the user — on purpose
      const status = info.kind === 'notFound' || info.kind === 'validation' ? 'notFound' : info.kind === 'forbidden' ? 'forbidden' : 'error';
      setState({ status, student: null, error: info });
    }
  }, [studentId]);

  useEffect(() => {
    mounted.current = true;
    setState(LOADING);
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  /** Replace the record with a fresher one the server just returned (after an edit or a status change). */
  const setStudent = useCallback((student) => {
    latest.current += 1; // any read still in flight is older than this
    setState({ status: 'ready', student, error: null });
  }, []);

  return { ...state, reload: load, setStudent };
};

export default useStudent;
