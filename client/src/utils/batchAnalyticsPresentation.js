// client/src/utils/batchAnalyticsPresentation.js
// Pure presentation formatters & label metadata for Batch Analytics (Module 35).

export const formatNullablePercent = (value) => {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return `${Number(value).toFixed(1).replace(/\.0$/, '')}%`;
};

export const formatDeltaPoints = (delta) => {
  if (delta === null || delta === undefined || Number.isNaN(Number(delta))) return 'Insufficient history';
  const num = Number(delta);
  const sign = num > 0 ? '+' : '';
  return `${sign}${num.toFixed(1).replace(/\.0$/, '')} pts`;
};

export const ATTENDANCE_BAND_META = Object.freeze({
  healthy:         { label: 'Healthy', tone: 'success' },
  near_threshold:  { label: 'Near Threshold', tone: 'warning' },
  below_threshold: { label: 'Below Threshold', tone: 'danger' },
  unmarked:        { label: 'Unmarked', tone: 'neutral' },
});

export const INSIGHT_SEVERITY_META = Object.freeze({
  positive:  { label: 'Positive Trend', variant: 'success' },
  attention: { label: 'Follow-Up Suggested', variant: 'warning' },
  info:      { label: 'Information', variant: 'info' },
});

export const STUDENT_FLAG_META = Object.freeze({
  low_attendance:         { label: 'Low Attendance', variant: 'warning' },
  needs_academic_support: { label: 'Academic Support', variant: 'danger' },
  no_evaluations_yet:     { label: 'No Results Yet', variant: 'neutral' },
});

export const ATTENDANCE_PERIOD_OPTIONS = Object.freeze([
  { value: 'all', label: 'All Time' },
  { value: '7d',  label: 'Last 7 Days' },
  { value: '30d', label: 'Last 30 Days' },
  { value: '90d', label: 'Last 90 Days' },
  { value: 'custom', label: 'Custom Date Range' },
]);

export const COMPARISON_SORT_OPTIONS = Object.freeze([
  { value: 'averagePercentage', label: 'Academic Average %' },
  { value: 'attendancePercentage', label: 'Attendance %' },
  { value: 'completedCount', label: 'Completed Evaluations' },
  { value: 'studentName', label: 'Student Name' },
]);
