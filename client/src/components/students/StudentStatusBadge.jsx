// client/src/components/students/StudentStatusBadge.jsx
// A student's status as a labelled badge. The meaning is the WORD (Active, Suspended …) — the dot and the colour only reinforce it, so the status
// is readable without colour (WCAG 1.4.1). An archived record carries a second, separate "Archived" badge.

import React from 'react';
import { Badge } from '../data-display';
import { statusMeta } from '../../utils/studentPresentation';

export const StudentStatusBadge = ({ status, archived = false, size = 'md', className = '' }) => {
  const meta = statusMeta(status);
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <Badge variant={meta.variant} size={size} dot>{meta.label}</Badge>
      {archived && <Badge size={size}>Archived</Badge>}
    </span>
  );
};

export default StudentStatusBadge;
