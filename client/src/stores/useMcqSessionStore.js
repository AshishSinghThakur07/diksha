// client/src/stores/useMcqSessionStore.js
// Reusable Zustand store tracking active question navigation, answer selection, flags, and visited state (Module 27).

import { create } from 'zustand';

const normalizeEntry = (entry = {}) => ({
  visited: Boolean(entry.visited),
  selectedOptionIds: Array.isArray(entry.selectedOptionIds) ? [...entry.selectedOptionIds] : [],
  flaggedForReview: Boolean(entry.flaggedForReview),
});

export const useMcqSessionStore = create((set, get) => ({
  questions: [],
  activeIndex: 0,
  responsesByQuestionId: {},

  initSession: (questions = [], initialResponses = {}) => {
    const responses = {};
    questions.forEach((q, idx) => {
      const qId = String(q.questionId || q._id || '');
      const existing = normalizeEntry(initialResponses[qId]);
      responses[qId] = idx === 0 ? { ...existing, visited: true } : existing;
    });
    set({
      questions,
      activeIndex: 0,
      responsesByQuestionId: responses,
    });
  },

  goToQuestion: (targetIndex) => {
    const { questions, responsesByQuestionId } = get();
    if (targetIndex < 0 || targetIndex >= questions.length) return;
    const qId = String(questions[targetIndex].questionId || questions[targetIndex]._id || '');
    const current = normalizeEntry(responsesByQuestionId[qId]);
    set({
      activeIndex: targetIndex,
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: { ...current, visited: true },
      },
    });
  },

  nextQuestion: () => {
    const { activeIndex, questions, goToQuestion } = get();
    if (activeIndex < questions.length - 1) goToQuestion(activeIndex + 1);
  },

  prevQuestion: () => {
    const { activeIndex, goToQuestion } = get();
    if (activeIndex > 0) goToQuestion(activeIndex - 1);
  },

  setSelection: (questionId, selectedOptionIds = []) => {
    const qId = String(questionId);
    const { responsesByQuestionId } = get();
    const current = normalizeEntry(responsesByQuestionId[qId]);
    set({
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: {
          ...current,
          visited: true,
          selectedOptionIds: [...new Set(selectedOptionIds)],
        },
      },
    });
  },

  clearResponse: (questionId) => {
    const qId = String(questionId);
    const { responsesByQuestionId } = get();
    const current = normalizeEntry(responsesByQuestionId[qId]);
    set({
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: {
          ...current,
          visited: true,
          selectedOptionIds: [],
        },
      },
    });
  },

  toggleFlag: (questionId) => {
    const qId = String(questionId);
    const { responsesByQuestionId } = get();
    const current = normalizeEntry(responsesByQuestionId[qId]);
    set({
      responsesByQuestionId: {
        ...responsesByQuestionId,
        [qId]: {
          ...current,
          visited: true,
          flaggedForReview: !current.flaggedForReview,
        },
      },
    });
  },

  resetSession: () => set({ questions: [], activeIndex: 0, responsesByQuestionId: {} }),
}));
