// client/src/components/subscription/SubscriptionBadges.jsx
// Status badges for subscriptions and plans. The meaning is in the TEXT; colour only reinforces it.

import React from 'react';
import { Badge } from '../data-display';
import { planStatusMeta, statusMeta } from '../../utils/subscriptionPresentation';

export const SubscriptionStatusBadge = ({ status, className = '' }) => {
  const meta = statusMeta(status);
  return <Badge variant={meta.variant} dot className={className}>{meta.label}</Badge>;
};

export const PlanStatusBadge = ({ status, className = '' }) => {
  const meta = planStatusMeta(status);
  return <Badge variant={meta.variant} dot className={className}>{meta.label}</Badge>;
};
