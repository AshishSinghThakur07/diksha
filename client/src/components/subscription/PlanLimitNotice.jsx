// client/src/components/subscription/PlanLimitNotice.jsx
// Explains WHY the server refused something because of the plan (limit reached, trial over, feature not included) and what to
// do next. Used wherever an action can be refused by the subscription, e.g. creating a branch. Renders nothing for errors
// that are not plan gates, so callers can drop it in unconditionally.

import React from 'react';
import { Link } from 'react-router-dom';
import { Alert } from '../feedback';
import { describeGate } from '../../utils/subscriptionPresentation';

/**
 * @param {{ error: object|null, canManage?: boolean }} props
 *   error:     the result of describeError()
 *   canManage: show the link to the subscription page (institute administrators only)
 */
export const PlanLimitNotice = ({ error, canManage = false, className = '' }) => {
  const gate = error ? describeGate(error) : null;
  if (!gate) return null;

  return (
    <Alert variant="warning" title={gate.title} className={className}>
      <p>{gate.message}</p>
      {gate.hint && <p className="mt-1">{gate.hint}</p>}
      {canManage && (
        <p className="mt-2">
          <Link to="/dashboard/subscription" className="font-medium underline underline-offset-2 hover:no-underline focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded">
            View your plan and usage
          </Link>
        </p>
      )}
    </Alert>
  );
};

export default PlanLimitNotice;
