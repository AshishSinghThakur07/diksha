// client/src/stores/useAttemptStore.js
// Client Examination Runtime Zustand Store & Pure Autosave/Countdown Helpers (Module 30).

import { create } from 'zustand';

const safeArray = (val) => (Array.isArray(val) ? val : []);

export const computeResponseIsAnswered = (questionType, payload = {}) => {
  if (!payload || typeof payload !== 'object') return false;
  if (safeArray(payload.selectedOptionIds).length > 0) return true;
  if (typeof payload.textResponse === 'string' && payload.textResponse.trim().length > 0) return true;
  if (safeArray(payload.attachmentFileIds).length > 0) return true;
  if (payload.blankResponses && typeof payload.blankResponses === 'object') {
    if (Object.values(payload.blankResponses).some((v) => String(v ?? '').trim().length > 0)) return true;
  }
  if (safeArray(payload.matchingPairs).length > 0) return true;
  if (safeArray(payload.orderedIds).length > 0) return true;
  if (payload.numericalValue !== null && payload.numericalValue !== undefined && String(payload.numericalValue).trim() !== '') {
    return true;
  }
  if (payload.subResponses && typeof payload.subResponses === 'object') {
    return Object.values(payload.subResponses).some((sub) => computeResponseIsAnswered('sub', sub));
  }
  return false;
};

export const computeServerClockOffsetMs = (serverNowIso, clientNowMs = Date.now()) => {
  const serverMs = serverNowIso ? Date.parse(serverNowIso) : NaN;
  if (!Number.isFinite(serverMs)) return 0;
  return serverMs - clientNowMs;
};

export const calculateRemainingSecondsFromOffset = (expiresAtIso, clockOffsetMs = 0, clientNowMs = Date.now()) => {
  const expiresMs = expiresAtIso ? Date.parse(expiresAtIso) : NaN;
  if (!Number.isFinite(expiresMs)) return 0;
  const correctedNowMs = clientNowMs + clockOffsetMs;
  return Math.max(0, Math.floor((expiresMs - correctedNowMs) / 1000));
};

export const formatCountdownClock = (totalSeconds = 0) => {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const rem = secs % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
};

const normalizeQuestionEntry = (q, idx, activeIdx) => {
  const saved = q.savedState || {};
  const payload = saved.responsePayload ? { ...saved.responsePayload } : {};
  const isVisited =
    (saved.responseStatus && saved.responseStatus !== 'not_visited') || idx === activeIdx || Boolean(saved.isAnswered);
  return {
    visited: isVisited,
    selectedOptionIds: safeArray(payload.selectedOptionIds),
    responsePayload: payload,
    isAnswered: Boolean(saved.isAnswered),
    flaggedForReview: Boolean(saved.markedForReview),
    lockedByReview: Boolean(saved.lockedByReview),
    responseStatus: saved.responseStatus || (isVisited ? 'unanswered' : 'not_visited'),
    revision: Number(saved.revision || 0),
    savedAt: saved.savedAt || null,
    dirty: false,
  };
};

let saveSeq = 0;
const nextSaveId = (qId) => {
  saveSeq += 1;
  return `cs_${Date.now()}_${saveSeq}_${String(qId).slice(-6)}`;
};

export const useAttemptStore = create((set, get) => ({
  attempt: null,
  timer: null,
  clockOffsetMs: 0,
  questions: [],
  activeIndex: 0,
  responsesByQuestionId: {},
  pendingQueue: {},
  saveStatus: 'idle', // 'idle' | 'saving' | 'saved' | 'retrying' | 'error'
  lastSavedAt: null,
  lastError: '',
  submissionReceipt: null,

  resetAttemptSession: () =>
    set({
      attempt: null,
      timer: null,
      clockOffsetMs: 0,
      questions: [],
      activeIndex: 0,
      responsesByQuestionId: {},
      pendingQueue: {},
      saveStatus: 'idle',
      lastSavedAt: null,
      lastError: '',
      submissionReceipt: null,
    }),

  initFromBundle: (bundle, clientNowMs = Date.now()) => {
    const questions = Array.isArray(bundle?.questions) ? bundle.questions : [];
    const attempt = bundle?.attempt || null;
    const timer = bundle?.timer || null;
    const activeIndex = Math.min(
      Math.max(0, Number(attempt?.currentQuestionIndex || 0)),
      Math.max(0, questions.length - 1)
    );
    const responses = {};
    questions.forEach((q, idx) => {
      const qId = String(q.questionId || q._id || '');
      responses[qId] = normalizeQuestionEntry(q, idx, activeIndex);
    });
    const clockOffsetMs = computeServerClockOffsetMs(timer?.serverNow, clientNowMs);

    set({
      attempt,
      timer,
      clockOffsetMs,
      questions,
      activeIndex,
      responsesByQuestionId: responses,
      pendingQueue: {},
      saveStatus: 'idle',
      lastError: '',
      submissionReceipt:
        attempt && attempt.status && attempt.status !== 'in_progress'
          ? { attempt, timer, alreadyFinalized: true }
          : null,
    });
  },

  syncTimerState: (timer, clientNowMs = Date.now()) => {
    if (!timer) return;
    set((state) => ({
      timer,
      clockOffsetMs: computeServerClockOffsetMs(timer.serverNow, clientNowMs),
      attempt: state.attempt
        ? {
            ...state.attempt,
            status: timer.status || state.attempt.status,
            submittedAt: timer.submittedAt ?? state.attempt.submittedAt,
          }
        : state.attempt,
    }));
  },

  canNavigateToIndex: (targetIndex) => {
    const { attempt, questions, activeIndex, responsesByQuestionId } = get();
    if (targetIndex < 0 || targetIndex >= questions.length) return false;
    if (attempt?.assessmentSnapshot?.navigationPolicy !== 'sequential') return true;
    const maxVisitedIdx = questions.reduce((mx, q, idx) => {
      const qId = String(q.questionId || q._id || '');
      return responsesByQuestionId[qId]?.visited ? Math.max(mx, idx) : mx;
    }, activeIndex);
    return targetIndex >= maxVisitedIdx && targetIndex <= maxVisitedIdx + 1;
  },

  navigateTo: (targetIndex) => {
    const { canNavigateToIndex, questions, responsesByQuestionId } = get();
    if (!canNavigateToIndex(targetIndex)) return false;
    const qId = String(questions[targetIndex].questionId || questions[targetIndex]._id || '');
    const cur = responsesByQuestionId[qId] || {
      visited: false,
      selectedOptionIds: [],
      responsePayload: {},
      isAnswered: false,
      flaggedForReview: false,
      lockedByReview: false,
      revision: 0,
      dirty: false,
    };
    set({
      activeIndex: targetIndex,
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: { ...cur, visited: true },
      },
    });
    return true;
  },

  setAnswerDraft: (questionId, nextPayload) => {
    const qId = String(questionId);
    const { attempt, questions, responsesByQuestionId, pendingQueue } = get();
    if (attempt?.status !== 'in_progress') return false;
    const current = responsesByQuestionId[qId];
    if (!current || (attempt?.assessmentSnapshot?.reviewPolicy === 'lock_reviewed' && current.lockedByReview)) {
      return false;
    }

    const qDoc = questions.find((q) => String(q.questionId || q._id) === qId);
    const isAnswered = computeResponseIsAnswered(qDoc?.questionType, nextPayload);
    const cleanPayload = nextPayload && typeof nextPayload === 'object' ? { ...nextPayload } : {};
    const saveId = nextSaveId(qId);

    set({
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: {
          ...current,
          visited: true,
          responsePayload: cleanPayload,
          selectedOptionIds: safeArray(cleanPayload.selectedOptionIds),
          isAnswered,
          dirty: true,
        },
      },
      pendingQueue: {
        ...pendingQueue,
        [qId]: {
          questionId: qId,
          responsePayload: cleanPayload,
          markedForReview: current.flaggedForReview,
          expectedRevision: current.revision,
          clientSaveId: saveId,
          attempts: 0,
        },
      },
      saveStatus: 'saving',
      lastError: '',
    });
    return saveId;
  },

  clearAnswerDraft: (questionId) => get().setAnswerDraft(questionId, {}),

  markQuestionFlagLocal: (questionId, nextMarked, lockedByReview = false) => {
    const qId = String(questionId);
    const { responsesByQuestionId } = get();
    const cur = responsesByQuestionId[qId];
    if (!cur) return;
    set({
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: {
          ...cur,
          visited: true,
          flaggedForReview: Boolean(nextMarked),
          lockedByReview: Boolean(cur.lockedByReview || lockedByReview),
        },
      },
    });
  },

  applyServerSaveAck: ({ questionId, clientSaveId, serverResponse, staleIgnored = false, timer = null, clientNowMs = Date.now() }) => {
    const qId = String(questionId);
    const { pendingQueue, responsesByQuestionId } = get();
    const pending = pendingQueue[qId];
    const hasNewerLocalDraft = pending && clientSaveId && pending.clientSaveId !== clientSaveId;

    const nextQueue = { ...pendingQueue };
    if (!hasNewerLocalDraft) delete nextQueue[qId];

    const prev = responsesByQuestionId[qId] || {};
    const serverPayload = serverResponse?.responsePayload ? { ...serverResponse.responsePayload } : prev.responsePayload;
    const shouldReplacePayload = Boolean(staleIgnored || !hasNewerLocalDraft);

    const nextEntry = {
      ...prev,
      visited: true,
      revision: Number(serverResponse?.revision ?? prev.revision ?? 1),
      lockedByReview: Boolean(serverResponse?.lockedByReview ?? prev.lockedByReview),
      flaggedForReview: Boolean(serverResponse?.markedForReview ?? prev.flaggedForReview),
      savedAt: serverResponse?.savedAt || prev.savedAt,
      responsePayload: shouldReplacePayload ? serverPayload : prev.responsePayload,
      selectedOptionIds: shouldReplacePayload ? safeArray(serverPayload?.selectedOptionIds) : prev.selectedOptionIds,
      isAnswered: shouldReplacePayload ? Boolean(serverResponse?.isAnswered) : prev.isAnswered,
      dirty: Boolean(hasNewerLocalDraft),
    };

    set({
      pendingQueue: nextQueue,
      responsesByQuestionId: { ...responsesByQuestionId, [qId]: nextEntry },
      saveStatus: Object.keys(nextQueue).length > 0 ? 'saving' : 'saved',
      lastSavedAt: new Date(clientNowMs).toISOString(),
      lastError: '',
      ...(timer ? { timer, clockOffsetMs: computeServerClockOffsetMs(timer.serverNow, clientNowMs) } : {}),
    });
  },

  markPendingFailure: (questionIds = [], errorMsg = 'Unable to save answers cleanly.', willRetry = true) => {
    const { pendingQueue } = get();
    const updatedQueue = { ...pendingQueue };
    for (const qId of questionIds) {
      if (updatedQueue[qId]) {
        updatedQueue[qId] = { ...updatedQueue[qId], attempts: (updatedQueue[qId].attempts || 0) + 1 };
      }
    }
    set({
      pendingQueue: updatedQueue,
      saveStatus: willRetry ? 'retrying' : 'error',
      lastError: errorMsg,
    });
  },

  setSubmissionReceipt: (receipt) =>
    set((state) => ({
      submissionReceipt: receipt,
      pendingQueue: {},
      saveStatus: 'saved',
      attempt: receipt?.attempt ? { ...state.attempt, ...receipt.attempt } : state.attempt,
      timer: receipt?.timer || state.timer,
    })),
}));
