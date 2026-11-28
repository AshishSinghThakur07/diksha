// client/src/utils/mcqSelectionEngine.js
// Pure client-side response status state machine and palette summary helpers (Module 27).

export const MCQ_RESPONSE_STATUSES = Object.freeze({
  NOT_VISITED:         'not_visited',
  UNANSWERED:          'unanswered',
  ANSWERED:            'answered',
  MARKED_FOR_REVIEW:   'marked_for_review',
  ANSWERED_AND_MARKED: 'answered_and_marked',
});

export const RESPONSE_STATUS_META = Object.freeze({
  [MCQ_RESPONSE_STATUSES.NOT_VISITED]: {
    label: 'Not Visited',
    tileClass: 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200',
    dotClass: 'bg-slate-300',
  },
  [MCQ_RESPONSE_STATUSES.UNANSWERED]: {
    label: 'Unanswered',
    tileClass: 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100',
    dotClass: 'bg-rose-500',
  },
  [MCQ_RESPONSE_STATUSES.ANSWERED]: {
    label: 'Answered',
    tileClass: 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700',
    dotClass: 'bg-emerald-600',
  },
  [MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW]: {
    label: 'Marked for Review',
    tileClass: 'bg-amber-500 text-white border-amber-500 hover:bg-amber-600',
    dotClass: 'bg-amber-500',
  },
  [MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED]: {
    label: 'Answered & Marked',
    tileClass: 'bg-violet-600 text-white border-violet-600 hover:bg-violet-700',
    dotClass: 'bg-violet-600',
  },
});

export function deriveQuestionResponseStatus({
  visited = false,
  selectedOptionIds = [],
  flaggedForReview = false,
  isAnswered = false,
  responseStatus = '',
} = {}) {
  const hasAnswer = Boolean(isAnswered) || (Array.isArray(selectedOptionIds) && selectedOptionIds.length > 0);
  if (hasAnswer && flaggedForReview) return MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED;
  if (hasAnswer) return MCQ_RESPONSE_STATUSES.ANSWERED;
  if (flaggedForReview) return MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW;
  if (responseStatus && responseStatus !== MCQ_RESPONSE_STATUSES.NOT_VISITED) return responseStatus;
  if (visited) return MCQ_RESPONSE_STATUSES.UNANSWERED;
  return MCQ_RESPONSE_STATUSES.NOT_VISITED;
}

export function summarizeQuestionPalette(questions = [], responsesByQuestionId = {}) {
  const counts = {
    total: questions.length,
    notVisited: 0,
    unanswered: 0,
    answered: 0,
    markedForReview: 0,
    answeredAndMarked: 0,
  };

  const items = questions.map((q, index) => {
    const qId = String(q.questionId || q._id || '');
    const entry = responsesByQuestionId[qId] || { visited: false, selectedOptionIds: [], flaggedForReview: false };
    const status = deriveQuestionResponseStatus(entry);

    if (status === MCQ_RESPONSE_STATUSES.ANSWERED_AND_MARKED) counts.answeredAndMarked += 1;
    else if (status === MCQ_RESPONSE_STATUSES.ANSWERED) counts.answered += 1;
    else if (status === MCQ_RESPONSE_STATUSES.MARKED_FOR_REVIEW) counts.markedForReview += 1;
    else if (status === MCQ_RESPONSE_STATUSES.UNANSWERED) counts.unanswered += 1;
    else counts.notVisited += 1;

    return {
      index,
      number: index + 1,
      questionId: qId,
      status,
      flaggedForReview: Boolean(entry.flaggedForReview),
      selectedCount: Array.isArray(entry.selectedOptionIds) ? entry.selectedOptionIds.length : 0,
    };
  });

  return { counts, items };
}
