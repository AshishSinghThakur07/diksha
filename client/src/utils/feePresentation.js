// client/src/utils/feePresentation.js
// Pure presentation formatters & badge/label dictionaries for Module 36 (Fee Management System).

export const toMinorUnits = (major) => {
  const num = Number(major);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
};

export const fromMinorUnits = (minor) => {
  const num = Number(minor || 0);
  if (!Number.isFinite(num)) return 0;
  return Number((num / 100).toFixed(2));
};

export const formatCurrencyMinor = (minor, currency = 'INR') => {
  const major = fromMinorUnits(minor);
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: currency || 'INR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(major);
  } catch {
    return `${currency || 'INR'} ${major.toFixed(2)}`;
  }
};

export const formatDateShort = (val) => {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const FEE_STRUCTURE_STATUS_META = Object.freeze({
  draft:    { label: 'Draft', variant: 'neutral' },
  active:   { label: 'Active', variant: 'success' },
  inactive: { label: 'Inactive', variant: 'warning' },
  archived: { label: 'Archived', variant: 'secondary' },
});

export const STUDENT_FEE_STATUS_META = Object.freeze({
  pending:        { label: 'Pending', variant: 'warning' },
  partially_paid: { label: 'Partially Paid', variant: 'info' },
  paid:           { label: 'Paid', variant: 'success' },
  overdue:        { label: 'Overdue', variant: 'danger' },
  waived:         { label: 'Waived', variant: 'success' },
  cancelled:      { label: 'Cancelled', variant: 'secondary' },
  archived:       { label: 'Archived', variant: 'secondary' },
});

export const INSTALLMENT_STATUS_META = Object.freeze({
  pending:        { label: 'Pending', variant: 'warning' },
  partially_paid: { label: 'Partially Paid', variant: 'info' },
  paid:           { label: 'Paid', variant: 'success' },
  overdue:        { label: 'Overdue', variant: 'danger' },
  waived:         { label: 'Waived', variant: 'success' },
  cancelled:      { label: 'Cancelled', variant: 'secondary' },
});

export const ADJUSTMENT_STATUS_META = Object.freeze({
  pending:  { label: 'Pending Approval', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'danger' },
  applied:  { label: 'Applied', variant: 'info' },
});

export const FEE_COMPONENT_TYPE_OPTIONS = Object.freeze([
  { value: 'tuition', label: 'Tuition Fee' },
  { value: 'admission', label: 'Admission Fee' },
  { value: 'registration', label: 'Registration Fee' },
  { value: 'examination', label: 'Examination Fee' },
  { value: 'laboratory', label: 'Laboratory Fee' },
  { value: 'transport', label: 'Transport Fee' },
  { value: 'miscellaneous', label: 'Miscellaneous' },
]);

export const CONCESSION_TYPE_OPTIONS = Object.freeze([
  { value: 'concession_fixed', label: 'Fixed Amount Concession' },
  { value: 'concession_percentage', label: 'Percentage Concession (%)' },
  { value: 'scholarship', label: 'Scholarship Award' },
  { value: 'discount', label: 'Approved Discount' },
  { value: 'special_adjustment', label: 'Special Adjustment' },
]);
