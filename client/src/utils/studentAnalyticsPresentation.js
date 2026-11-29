// client/src/utils/studentAnalyticsPresentation.js
// Formatters, Trend Labels & Guard Helpers for Student Performance Analytics (Module 34).

export const formatNullablePercent = (val, fallback = 'No data') => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return fallback;
  const n = Number(val);
  return `${n.toFixed(2).replace(/\.00$/, '')}%`;
};

export const formatDeltaPoints = (val) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  const sign = n > 0 ? '+' : '';
  return `${sign}${n.toFixed(2).replace(/\.00$/, '')} pts`;
};

export const TREND_META = Object.freeze({
  improving:         { label: 'Improving', variant: 'success' },
  declining:         { label: 'Needs Attention', variant: 'danger' },
  steady:            { label: 'Steady', variant: 'primary' },
  insufficient_data: { label: 'Insufficient Data', variant: 'secondary' },
});

export const TOPIC_INDICATOR_META = Object.freeze({
  strength:          { label: 'Strength', variant: 'success' },
  focus_area:        { label: 'Focus Area', variant: 'danger' },
  steady:            { label: 'On Track', variant: 'primary' },
  insufficient_data: { label: 'Insufficient Observations', variant: 'secondary' },
});

export const QUESTION_TYPE_LABELS = Object.freeze({
  single_choice:    'Single Choice',
  multiple_choice:  'Multiple Choice',
  true_false:       'True / False',
  short_answer:     'Short Answer',
  long_answer:      'Long Answer',
  fill_blank:       'Fill in Blanks',
  numerical:        'Numerical',
  assertion_reason: 'Assertion / Reason',
  match_following:  'Match Following',
  case_study:       'Case Study',
  matrix_grid:      'Matrix Grid',
  image_based:      'Image Based',
  file_upload:      'File Upload',
  subjective:       'Subjective',
});

export const formatQuestionTypeLabel = (qt) => QUESTION_TYPE_LABELS[qt] || String(qt || '').replace(/_/g, ' ');
