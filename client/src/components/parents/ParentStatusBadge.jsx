// client/src/components/parents/ParentStatusBadge.jsx
import React from 'react';
import { Badge } from '../data-display';

const STATUS_MAP = {
  active: { label: 'Active', variant: 'success' },
  archived: { label: 'Archived', variant: 'secondary' },
};

export const ParentStatusBadge = ({ status }) => {
  const meta = STATUS_MAP[status] || { label: status, variant: 'default' };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
};

export default ParentStatusBadge;
