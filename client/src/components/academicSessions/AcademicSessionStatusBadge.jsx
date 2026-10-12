// client/src/components/academicSessions/AcademicSessionStatusBadge.jsx
// A session's status as a labelled badge, plus a separate "Current" badge when it is the institute's
// current session. The meaning is the WORD — the dot and the colour only reinforce it (WCAG 1.4.1).

import React from 'react';
import { Badge } from '../data-display';
import { statusMeta } from '../../utils/academicSessionPresentation';

export const AcademicSessionStatusBadge = ({ status, isCurrent = false, size = 'md', className = '' }) => {
  const meta = statusMeta(status);
  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <Badge variant={meta.variant} size={size} dot>{meta.label}</Badge>
      {isCurrent && <Badge variant="primary" size={size}>Current</Badge>}
    </span>
  );
};

export default AcademicSessionStatusBadge;
