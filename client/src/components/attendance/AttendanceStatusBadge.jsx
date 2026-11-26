// client/src/components/attendance/AttendanceStatusBadge.jsx
import React from 'react';
import { Badge } from '../data-display';

const STATUS_META = {
  present:   { label: 'Present',   variant: 'success' },
  absent:    { label: 'Absent',    variant: 'danger' },
  late:      { label: 'Late',      variant: 'warning' },
  leave:     { label: 'Leave',     variant: 'info' },
  unmarked:  { label: 'Unmarked',  variant: 'secondary' },
  mixed:     { label: 'Partial',   variant: 'info' },
  draft:     { label: 'Draft',     variant: 'secondary' },
  marked:    { label: 'Marked',    variant: 'info' },
  finalized: { label: 'Finalized', variant: 'success' },
  pending:   { label: 'Pending',   variant: 'warning' },
};

export const AttendanceStatusBadge = ({ status }) => {
  const meta = STATUS_META[status] || { label: status || 'Unknown', variant: 'secondary' };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
};

export default AttendanceStatusBadge;
